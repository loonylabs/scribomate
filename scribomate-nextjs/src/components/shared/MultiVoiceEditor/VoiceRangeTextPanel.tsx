'use client';

/**
 * Multi-Voice V2 — Text panel for range-based voice assignment.
 *
 * Renders the section text as flowing prose with colored highlights per
 * assigned range. Supports text selection (mouseup) to yield a pending
 * selection the sidebar can act on.
 *
 * Based on the V1 VoiceAssignmentTextPanel pattern (offset-based DOM-to-
 * offset computation), adapted for V2 ranges (speaker + scenic style +
 * tags instead of modelName + voiceId).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils/cn';
import {
  getSpeakerColor,
  resizeRangeBoundary,
  type VoiceColorConfig,
} from '@/lib/voice/ranges';
import {
  snapToWordBoundary,
  findSentenceStarts,
  selectToStrongPunct,
  expandWordLeft,
  expandWordRight,
} from '@/lib/voice/wordBoundary';
import type { VoiceRange, VoiceAssignmentSpeaker } from '@/lib/voice/types';

export interface PendingSelection {
  startOffset: number;
  endOffset: number;
  text: string;
  rect: { top: number; left: number; width: number; height: number };
}

interface Props {
  text: string;
  ranges: VoiceRange[];
  speakers: VoiceAssignmentSpeaker[];
  selectedRangeId: string | null;
  pendingSelection: PendingSelection | null;
  onSelectRange: (rangeId: string) => void;
  onTextSelect: (selection: PendingSelection | null) => void;
  onAssignPending: (speakerName: string) => void;
  onClearPending: () => void;
  /** Called after a drag-resize completes with the new ranges array. */
  onResizeRanges: (nextRanges: VoiceRange[]) => void;
  /** Mobile: whether edit/assign mode is active (shows sentence triggers + expand buttons). */
  editMode?: boolean;
  /** Mobile: true when viewport < lg breakpoint. Controls which interaction model renders. */
  isMobile?: boolean;
}

interface RenderChunk {
  type: 'range' | 'gap' | 'pending';
  startOffset: number;
  endOffset: number;
  text: string;
  range?: VoiceRange;
}

function buildRenderChunks(
  text: string,
  ranges: VoiceRange[],
  pendingSelection?: PendingSelection | null,
): RenderChunk[] {
  const sorted = [...ranges].sort((a, b) => a.startOffset - b.startOffset);
  const rawChunks: RenderChunk[] = [];
  let cursor = 0;
  for (const r of sorted) {
    if (r.startOffset > cursor) {
      rawChunks.push({
        type: 'gap',
        startOffset: cursor,
        endOffset: r.startOffset,
        text: text.slice(cursor, r.startOffset),
      });
    }
    rawChunks.push({
      type: 'range',
      startOffset: r.startOffset,
      endOffset: r.endOffset,
      text: text.slice(r.startOffset, r.endOffset),
      range: r,
    });
    cursor = Math.max(cursor, r.endOffset);
  }
  if (cursor < text.length) {
    rawChunks.push({
      type: 'gap',
      startOffset: cursor,
      endOffset: text.length,
      text: text.slice(cursor),
    });
  }

  // Split ALL chunks (gap AND range) at pending selection boundaries so the
  // pending highlight renders correctly even when the selection overlaps existing ranges.
  if (!pendingSelection) return rawChunks;
  const { startOffset: ps, endOffset: pe } = pendingSelection;
  const result: RenderChunk[] = [];
  for (const chunk of rawChunks) {
    const { startOffset: cs, endOffset: ce } = chunk;
    // No overlap — keep as-is
    if (pe <= cs || ps >= ce) { result.push(chunk); continue; }
    const clampStart = Math.max(cs, ps);
    const clampEnd = Math.min(ce, pe);
    // Before-pending portion (same type as original)
    if (clampStart > cs) {
      result.push({ ...chunk, endOffset: clampStart, text: text.slice(cs, clampStart) });
    }
    // Pending portion — always type 'pending', range ref dropped intentionally
    result.push({ type: 'pending', startOffset: clampStart, endOffset: clampEnd, text: text.slice(clampStart, clampEnd) });
    // After-pending portion (same type as original)
    if (clampEnd < ce) {
      result.push({ ...chunk, startOffset: clampEnd, text: text.slice(clampEnd, ce) });
    }
  }
  return result;
}

/**
 * Compute character offset from a DOM selection point within the text
 * container. Walks text nodes and counts characters. Skips nodes marked
 * with `data-voice-badge` so badge text doesn't pollute the offset.
 */
function getCharOffset(container: HTMLElement, node: Node, offset: number): number {
  let charCount = 0;
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(textNode) {
      const parent = textNode.parentElement as HTMLElement | null;
      if (parent?.closest('[data-voice-badge], [data-tag-badge]')) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let currentNode = walker.nextNode();
  while (currentNode) {
    if (currentNode === node) {
      return charCount + offset;
    }
    charCount += (currentNode.textContent?.length ?? 0);
    currentNode = walker.nextNode();
  }
  return charCount;
}

/**
 * True iff `node` is inside a speaker badge, tag badge, or resize handle
 * (all marked with `data-voice-badge` / `data-tag-badge`). Their content is
 * meta-UI, not prose, so caret positions inside them must not produce a
 * character offset.
 */
function isInsideBadge(container: HTMLElement, node: Node): boolean {
  const el = node.nodeType === Node.TEXT_NODE
    ? node.parentElement
    : (node as Element);
  if (!el || !container.contains(el)) return false;
  return !!el.closest('[data-voice-badge], [data-tag-badge]');
}

/**
 * Map a mouse event (clientX/clientY) to a character offset within the given
 * container. Uses the standard caret-position browser APIs — `caretPositionFromPoint`
 * where supported, falling back to `caretRangeFromPoint`. Returns `null` if no
 * caret position exists at the given point, or if the caret lands inside a
 * badge/handle.
 *
 * Why reject badge-interior positions: the tree walker in `getCharOffset()`
 * filters badge text nodes, so if we handed a badge-interior node to it the
 * loop would never match and fall through to `text.length`. At the left edge
 * that clamps `startOffset` to `endOffset - 1` — collapsing the range to one
 * char for a frame. During a drag, layout shifts can momentarily slide a
 * neighbor badge under the cursor, producing a nasty flicker where the
 * segment visibly snaps to ~1 char wide for ~100ms before recovering.
 */
function mouseToOffset(
  container: HTMLElement,
  clientX: number,
  clientY: number,
  options?: { ignoreBadges?: boolean },
): number | null {
  const ignoreBadges = options?.ignoreBadges ?? false;
  // Prefer caretPositionFromPoint (Firefox, Chrome 128+).
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  if (typeof doc.caretPositionFromPoint === 'function') {
    const pos = doc.caretPositionFromPoint(clientX, clientY);
    if (!pos) return null;
    if (!container.contains(pos.offsetNode)) return null;
    if (!ignoreBadges && isInsideBadge(container, pos.offsetNode)) return null;
    return getCharOffset(container, pos.offsetNode, pos.offset);
  }
  // Legacy fallback (Chrome < 128 / Safari).
  const docLegacy = document as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  if (typeof docLegacy.caretRangeFromPoint === 'function') {
    const r = docLegacy.caretRangeFromPoint(clientX, clientY);
    if (!r) return null;
    if (!container.contains(r.startContainer)) return null;
    if (!ignoreBadges && isInsideBadge(container, r.startContainer)) return null;
    return getCharOffset(container, r.startContainer, r.startOffset);
  }
  return null;
}

interface DragState {
  rangeId: string;
  side: 'left' | 'right';
  previewOffset: number;
}

export const VoiceRangeTextPanel: React.FC<Props> = ({
  text, ranges, speakers, selectedRangeId, pendingSelection,
  onSelectRange, onTextSelect, onAssignPending, onClearPending, onResizeRanges,
  editMode = false, isMobile = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const speakerNames = useMemo(() => speakers.map((s) => s.speaker), [speakers]);

  // Mobile: sentence start offsets for trigger buttons (only computed when needed)
  const sentenceStarts = useMemo(
    () => (isMobile && editMode ? findSentenceStarts(text) : []),
    [isMobile, editMode, text],
  );

  const handleSentenceTrigger = useCallback((sentenceStart: number) => {
    const end = selectToStrongPunct(text, sentenceStart);
    onTextSelect({
      startOffset: sentenceStart,
      endOffset: end,
      text: text.slice(sentenceStart, end),
      rect: { top: 0, left: 0, width: 0, height: 0 },
    });
  }, [text, onTextSelect]);

  const handleExpandLeft = useCallback(() => {
    if (pendingSelection) {
      const newStart = expandWordLeft(text, pendingSelection.startOffset);
      if (newStart === pendingSelection.startOffset) return;
      onTextSelect({ ...pendingSelection, startOffset: newStart, text: text.slice(newStart, pendingSelection.endOffset) });
      return;
    }
    if (selectedRangeId) {
      const range = ranges.find((r) => r.id === selectedRangeId);
      if (!range) return;
      const newStart = expandWordLeft(text, range.startOffset);
      if (newStart === range.startOffset) return;
      onResizeRanges(resizeRangeBoundary(ranges, selectedRangeId, 'left', newStart, text.length));
    }
  }, [pendingSelection, selectedRangeId, ranges, text, onTextSelect, onResizeRanges]);

  const handleExpandRight = useCallback(() => {
    if (pendingSelection) {
      const newEnd = expandWordRight(text, pendingSelection.endOffset);
      if (newEnd === pendingSelection.endOffset) return;
      onTextSelect({ ...pendingSelection, endOffset: newEnd, text: text.slice(pendingSelection.startOffset, newEnd) });
      return;
    }
    if (selectedRangeId) {
      const range = ranges.find((r) => r.id === selectedRangeId);
      if (!range) return;
      const newEnd = expandWordRight(text, range.endOffset);
      if (newEnd === range.endOffset) return;
      onResizeRanges(resizeRangeBoundary(ranges, selectedRangeId, 'right', newEnd, text.length));
    }
  }, [pendingSelection, selectedRangeId, ranges, text, onTextSelect, onResizeRanges]);

  // When pendingSelection has a zero rect (set programmatically via sentence trigger),
  // compute the actual DOM rect from the rendered pending span and update it.
  useEffect(() => {
    if (!pendingSelection) return;
    const { rect } = pendingSelection;
    if (rect.width !== 0 || rect.height !== 0) return; // already has a real rect
    const span = containerRef.current?.querySelector('[data-pending="true"]');
    if (!span) return;
    const domRect = span.getBoundingClientRect();
    if (domRect.width === 0 && domRect.height === 0) return;
    onTextSelect({ ...pendingSelection, rect: { top: domRect.top, left: domRect.left, width: domRect.width, height: domRect.height } });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSelection?.startOffset, pendingSelection?.endOffset]);

  const [drag, setDrag] = useState<DragState | null>(null);
  // Keep refs to avoid attaching fresh listeners on every state update during drag.
  const rangesRef = useRef(ranges);
  const textRef = useRef(text);
  // Tracks whether handleMouseUp just processed a text selection. The `click`
  // event fires after `mouseup` in the same tick, so by the time RangeHighlight's
  // onClick runs the browser selection is already gone (we clear it in handleMouseUp).
  // This ref lets RangeHighlight know it should NOT treat the click as a range-select.
  const justSelectedTextRef = useRef(false);
  // Last valid (non-badge) offset seen during the current drag. Used as fallback
  // when caretPositionFromPoint lands inside a badge node — instead of snapping
  // to text.length (getCharOffset fallthrough) or freezing (null), we hold the
  // last good position which is imperceptible at normal drag speeds.
  const lastValidDragOffsetRef = useRef<number | null>(null);
  useEffect(() => { rangesRef.current = ranges; }, [ranges]);
  useEffect(() => { textRef.current = text; }, [text]);

  // During a drag, render a CHAR-EXACT preview of the resized ranges — the
  // boundary follows the cursor precisely, one character at a time. Word-
  // boundary snapping happens only at mouseup (see `onUp` below).
  //
  // Rationale (debugging session 2026-04-18): live-snap-preview caused a
  // flicker feedback loop at neighbor-segment edges. Each snap shifted the
  // neighbor's inline speaker-badge sideways by several chars, which reflowed
  // the text under the cursor, which changed the raw offset, which snapped to
  // a different word, which shifted the badge again — oscillation. Char-exact
  // preview avoids the loop entirely because the layout only moves sub-char.
  const displayRanges = useMemo(() => {
    if (!drag) return ranges;
    return resizeRangeBoundary(ranges, drag.rangeId, drag.side, drag.previewOffset, text.length);
  }, [drag, ranges, text]);

  const chunks = useMemo(
    () => buildRenderChunks(text, displayRanges, pendingSelection),
    [text, displayRanges, pendingSelection],
  );

  // ---- Drag lifecycle ------------------------------------------------------
  useEffect(() => {
    if (!drag) return;

    const onMove = (e: MouseEvent) => {
      if (!containerRef.current) return;
      const raw = mouseToOffset(containerRef.current, e.clientX, e.clientY);
      // When caretPositionFromPoint lands on a badge/handle node, mouseToOffset
      // returns null (getCharOffset would fall through to text.length = wrong value).
      // Use the last valid offset instead — holds position briefly while the cursor
      // crosses the handle hit-zone, imperceptible at normal drag speeds.
      const effective = raw ?? lastValidDragOffsetRef.current;
      if (effective == null) return;
      if (raw != null) lastValidDragOffsetRef.current = raw;
      setDrag((d) => {
        if (!d) return d;
        if (Math.abs(effective - d.previewOffset) <= 1) return d;
        return { ...d, previewOffset: effective };
      });
    };

    const onUp = () => {
      const current = drag;
      if (current) {
        const snapped = snapToWordBoundary(textRef.current, current.previewOffset, current.side);
        const next = resizeRangeBoundary(
          rangesRef.current,
          current.rangeId,
          current.side,
          snapped,
          textRef.current.length,
        );
        if (next !== rangesRef.current) onResizeRanges(next);
      }
      setDrag(null);
      // Clear any text selection that may have formed during the drag.
      window.getSelection()?.removeAllRanges();
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
  }, [drag, onResizeRanges]);

  const handleResizeStart = useCallback((rangeId: string, side: 'left' | 'right', e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startOffset = rangesRef.current.find((r) => r.id === rangeId);
    if (!startOffset) return;
    lastValidDragOffsetRef.current = null;
    setDrag({
      rangeId,
      side,
      previewOffset: side === 'left' ? startOffset.startOffset : startOffset.endOffset,
    });
  }, []);

  const handleMouseUp = useCallback(() => {
    // Ignore plain-click mouseups that happen while dragging a handle.
    if (drag) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !containerRef.current) {
      onTextSelect(null);
      return;
    }
    const range = selection.getRangeAt(0);
    if (
      !containerRef.current.contains(range.startContainer) ||
      !containerRef.current.contains(range.endContainer)
    ) {
      onTextSelect(null);
      return;
    }
    const startOffset = getCharOffset(containerRef.current, range.startContainer, range.startOffset);
    const endOffset = getCharOffset(containerRef.current, range.endContainer, range.endOffset);
    const normalizedStart = Math.min(startOffset, endOffset);
    const normalizedEnd = Math.max(startOffset, endOffset);
    if (normalizedStart === normalizedEnd) {
      onTextSelect(null);
      return;
    }
    const clampedStart = Math.max(0, normalizedStart);
    const clampedEnd = Math.min(text.length, normalizedEnd);
    // Capture viewport-relative rect before clearing the native selection
    const domRect = range.getBoundingClientRect();
    const rect = { top: domRect.top, left: domRect.left, width: domRect.width, height: domRect.height };
    // Clear native selection immediately so our custom highlight takes over.
    // Set the flag BEFORE clearing so RangeHighlight's click handler (which fires
    // after mouseup in the same tick) can skip the range-select logic.
    justSelectedTextRef.current = true;
    setTimeout(() => { justSelectedTextRef.current = false; }, 0);
    selection.removeAllRanges();
    onTextSelect({
      startOffset: clampedStart,
      endOffset: clampedEnd,
      text: text.slice(clampedStart, clampedEnd),
      rect,
    });
  }, [text, onTextSelect, drag]);

  return (
    <>
      <div
        ref={containerRef}
        className="whitespace-pre-wrap text-text-primary text-[15px] leading-[1.85] select-text font-serif p-8 pb-16"
        onMouseUp={handleMouseUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        {(() => {
          // Compute first/last pending chunk indices for inline +/+ button placement
          const firstPendingIdx = isMobile ? chunks.findIndex((c) => c.type === 'pending') : -1;
          const lastPendingIdx = isMobile ? chunks.map((c) => c.type).lastIndexOf('pending') : -1;
          // Compute selected range chunk index for inline +/+ on assigned ranges
          const selectedRangeChunkIdx = isMobile && selectedRangeId
            ? chunks.findIndex((c) => c.type === 'range' && c.range?.id === selectedRangeId)
            : -1;
          const showExpandBtns = isMobile && !drag;

          return chunks.map((chunk, i) => {
          const needsLeftBtn = showExpandBtns && (i === firstPendingIdx || i === selectedRangeChunkIdx);
          const needsRightBtn = showExpandBtns && (i === lastPendingIdx || i === selectedRangeChunkIdx);

          if (chunk.type === 'range' && chunk.range) {
            const color = getSpeakerColor(chunk.range.speaker, speakerNames);
            const isSelected = chunk.range.id === selectedRangeId;
            const node = (
              <RangeHighlight
                key={`range-${chunk.range.id}-${chunk.startOffset}`}
                range={chunk.range}
                text={chunk.text}
                color={color}
                selected={isSelected}
                hideBadge={!!drag}
                dragSide={drag?.rangeId === chunk.range.id ? drag.side : null}
                justSelectedTextRef={justSelectedTextRef}
                onClick={() => onSelectRange(chunk.range!.id)}
                onResizeStart={handleResizeStart}
              />
            );
            if (!needsLeftBtn && !needsRightBtn) return node;
            return (
              <React.Fragment key={`range-wrap-${chunk.range.id}`}>
                {needsLeftBtn && <InlineExpandButton side="left" onExpand={handleExpandLeft} />}
                {node}
                {needsRightBtn && <InlineExpandButton side="right" onExpand={handleExpandRight} />}
              </React.Fragment>
            );
          }
          if (chunk.type === 'pending') {
            const node = (
              <span
                key={`pending-${chunk.startOffset}-${i}`}
                data-pending="true"
                className="inline bg-violet-500/15 border-b-2 border-dashed border-violet-400/60 box-decoration-clone"
              >
                {chunk.text}
              </span>
            );
            if (!needsLeftBtn && !needsRightBtn) return node;
            return (
              <React.Fragment key={`pending-wrap-${chunk.startOffset}-${i}`}>
                {needsLeftBtn && <InlineExpandButton side="left" onExpand={handleExpandLeft} />}
                {node}
                {needsRightBtn && <InlineExpandButton side="right" onExpand={handleExpandRight} />}
              </React.Fragment>
            );
          }
          // Gap chunk — may contain sentence-trigger buttons on mobile
          const gapContent = chunk.text;
          if (isMobile && editMode && sentenceStarts.length > 0) {
            // Split this gap at any sentence starts that fall within it
            const triggersInChunk = sentenceStarts.filter(
              (s) => s > chunk.startOffset && s < chunk.endOffset,
            );
            if (triggersInChunk.length > 0) {
              const parts: React.ReactNode[] = [];
              let cursor = chunk.startOffset;
              if (sentenceStarts.includes(chunk.startOffset)) {
                parts.push(
                  <SentenceTriggerButton
                    key={`trigger-${chunk.startOffset}`}
                    offset={chunk.startOffset}
                    onTrigger={handleSentenceTrigger}
                  />,
                );
              }
              for (const triggerOffset of triggersInChunk) {
                if (triggerOffset > cursor) {
                  parts.push(
                    <span key={`gap-pre-${cursor}`} className="border-b border-text-muted/20 border-dashed">
                      {text.slice(cursor, triggerOffset)}
                    </span>,
                  );
                }
                parts.push(
                  <SentenceTriggerButton
                    key={`trigger-${triggerOffset}`}
                    offset={triggerOffset}
                    onTrigger={handleSentenceTrigger}
                  />,
                );
                cursor = triggerOffset;
              }
              if (cursor < chunk.endOffset) {
                parts.push(
                  <span key={`gap-post-${cursor}`} className="border-b border-text-muted/20 border-dashed">
                    {text.slice(cursor, chunk.endOffset)}
                  </span>,
                );
              }
              return <React.Fragment key={`gap-${chunk.startOffset}-${i}`}>{parts}</React.Fragment>;
            }
          }
          return (
            <span
              key={`gap-${chunk.startOffset}-${i}`}
              className="border-b border-text-muted/20 border-dashed"
            >
              {/* Mobile: inject sentence trigger at the start of a gap that begins a sentence */}
              {isMobile && editMode && sentenceStarts.includes(chunk.startOffset) && (
                <SentenceTriggerButton offset={chunk.startOffset} onTrigger={handleSentenceTrigger} />
              )}
              {gapContent}
            </span>
          );
        });
        })()}
      </div>
      {/* Floating chip panel — desktop and mobile (appears above selection) */}
      {pendingSelection && pendingSelection.rect.width > 0 && (
        <FloatingAssignChips
          pendingSelection={pendingSelection}
          speakers={speakers}
          speakerNames={speakerNames}
          onAssign={onAssignPending}
          onClear={onClearPending}
        />
      )}
    </>
  );
};

interface RangeHighlightProps {
  range: VoiceRange;
  text: string;
  color: VoiceColorConfig;
  selected: boolean;
  /** Hide the speaker badge — set during drag to prevent neighbor badges from blocking caretPositionFromPoint. */
  hideBadge: boolean;
  /** Which boundary of this range is being dragged right now, if any. */
  dragSide: 'left' | 'right' | null;
  /** Ref set to true by the parent when a text selection was just processed in mouseup. */
  justSelectedTextRef: React.RefObject<boolean>;
  onClick: () => void;
  onResizeStart: (rangeId: string, side: 'left' | 'right', e: React.MouseEvent) => void;
}

const StylePromptTooltip: React.FC<{ text: string; x: number; y: number }> = ({ text, x, y }) => {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  if (!mounted) return null;
  return createPortal(
    <div
      style={{ top: y - 12, left: x, transform: 'translate(-50%, -100%)' }}
      className={cn(
        'fixed z-[9999] pointer-events-none select-none',
        'max-w-xs rounded-md px-2.5 py-1.5',
        'bg-panel border border-border shadow-lg',
        'text-[11px] leading-snug text-text-secondary font-sans whitespace-pre-wrap',
      )}
    >
      <span className="block text-[10px] font-semibold text-text-muted mb-0.5 uppercase tracking-wide">Style</span>
      {text}
    </div>,
    document.body,
  );
};

const RangeHighlight: React.FC<RangeHighlightProps> = ({
  range, text, color, selected, hideBadge, dragSide, justSelectedTextRef, onClick, onResizeStart,
}) => {
  const handleClick = (e: React.MouseEvent) => {
    // If the parent's handleMouseUp just processed a text selection (and already
    // cleared the browser selection), skip the range-select to avoid overriding
    // the pending selection state.
    if (justSelectedTextRef.current) return;
    // Also guard against any residual non-collapsed selection
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    e.stopPropagation();
    onClick();
  };

  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);

  // Textmarker gradient: a thick stripe in the lower part of the segment's
  // background box — sits *under* the letters (not through them), so it reads
  // as a highlighter trace rather than a strikethrough. During drag the
  // opacity bumps from 0.5 → 0.7 so the user sees live boundary feedback
  // without the old ring-box.
  //
  // Note: on `display: inline` elements the background box only reaches the
  // descender edge, not the line-height edge — so to place the stripe *below*
  // the descender we expand the bg box downward with `pb-[4px]` (see the
  // selected-only class below). `box-decoration-clone` ensures padding and
  // gradient are applied per line on multi-line ranges.
  const highlighterAlpha = dragSide ? 0.7 : 0.5;
  const highlighterStyle: React.CSSProperties | undefined = selected
    ? {
        backgroundImage: `linear-gradient(transparent 82%, rgb(${color.highlighterRgb} / ${highlighterAlpha}) 82%, rgb(${color.highlighterRgb} / ${highlighterAlpha}) 100%, transparent 100%)`,
      }
    : undefined;

  return (
    <span
      data-range-id={range.id}
      role="button"
      tabIndex={0}
      onClick={handleClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); onClick(); }
      }}
      onMouseMove={(e) => { if (range.stylePromptOverride) setTooltipPos({ x: e.clientX, y: e.clientY }); }}
      onMouseLeave={() => setTooltipPos(null)}
      style={highlighterStyle}
      // `group` so handles react to hover anywhere on the segment (not just
      // on their 14px hit-zone). `mx-1` adds 4px breathing room on each side
      // so adjacent segments get ~8px of air between them — enough for the
      // handle hit-zones (which straddle the bg edge with half inside, half
      // outside) to live comfortably without overlapping the neighbor's
      // content.
      className={cn(
        'relative inline cursor-pointer rounded-sm group mx-1 focus:outline-none',
        // Disable transitions during drag — rapid previewOffset updates would
        // trigger concurrent CSS transitions on background/gradient, producing
        // visible flicker between speaker colors.
        dragSide ? 'transition-none' : 'transition-all',
        color.bg,
        // `pb-[4px]` expands the inline-element's background box downward so
        // the highlighter stripe can live *below* the descender edge where it
        // visually belongs. Only applied when selected so inactive segments
        // stay compact and unchanged.
        selected && 'box-decoration-clone pb-[4px]',
      )}
    >
      {selected && (
        <ResizeHandle
          side="left"
          forceVisible={dragSide === 'left'}
          highlighterRgb={color.highlighterRgb}
          onMouseDown={(e) => onResizeStart(range.id, 'left', e)}
        />
      )}
      {range.stylePromptOverride && tooltipPos && (
        <StylePromptTooltip text={range.stylePromptOverride} x={tooltipPos.x} y={tooltipPos.y} />
      )}
      {range.tags && range.tags.length > 0 && (
        <span
          data-tag-badge
          className={cn(
            'mr-1 text-[11px] font-semibold',
            'text-accent-mint',
            'pointer-events-none select-none',
          )}
        >
          {range.tags.map((t) => `[${t}]`).join(' ')}
        </span>
      )}
      {!selected && !hideBadge && (
        <span
          data-voice-badge
          className={cn(
            'inline-block align-middle mr-1 text-[10px] font-semibold px-1.5 py-0 rounded-full',
            'border pointer-events-none select-none whitespace-nowrap',
            color.text,
            color.border,
            'bg-panel',
          )}
        >
          {range.speaker}
        </span>
      )}
      {text}
      {selected && (
        <ResizeHandle
          side="right"
          forceVisible={dragSide === 'right'}
          highlighterRgb={color.highlighterRgb}
          onMouseDown={(e) => onResizeStart(range.id, 'right', e)}
        />
      )}
    </span>
  );
};

// ---------------------------------------------------------------------------
// Floating chip panel — appears above the pending text selection
// ---------------------------------------------------------------------------

const FloatingAssignChips: React.FC<{
  pendingSelection: PendingSelection;
  speakers: VoiceAssignmentSpeaker[];
  speakerNames: string[];
  onAssign: (speakerName: string) => void;
  onClear: () => void;
}> = ({ pendingSelection, speakers, speakerNames, onAssign, onClear }) => {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  const { rect } = pendingSelection;
  // Panel appears above the selection; flip below if too close to top
  const PANEL_HEIGHT = 44;
  const GAP = 8;
  const top = rect.top - PANEL_HEIGHT - GAP < 0
    ? rect.top + rect.height + GAP
    : rect.top - PANEL_HEIGHT - GAP;
  const left = rect.left + rect.width / 2;

  if (!mounted) return null;

  return createPortal(
    <div
      style={{ top, left, transform: 'translateX(-50%)' }}
      className={cn(
        'fixed z-[9999] flex items-center gap-1.5 px-2.5 py-2',
        'rounded-xl border border-border bg-panel shadow-lg',
        'whitespace-nowrap',
      )}
      // Prevent mousedown from stealing focus / triggering onTextSelect(null)
      onMouseDown={(e) => e.preventDefault()}
    >
      {speakers.map((s) => {
        const color = getSpeakerColor(s.speaker, speakerNames);
        return (
          <button
            key={s.speaker}
            type="button"
            onClick={() => onAssign(s.speaker)}
            className={cn(
              'flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium',
              'transition-colors',
              color.border,
              'hover:' + color.bg,
              color.text,
              'bg-panel',
            )}
          >
            <span className={cn('inline-block h-2 w-2 rounded-full', color.bg, color.border)} />
            {s.speaker}
          </button>
        );
      })}
      <button
        type="button"
        onClick={onClear}
        className="ml-1 text-text-muted hover:text-text-primary text-sm leading-none px-1"
        aria-label="Auswahl verwerfen"
      >
        ×
      </button>
    </div>,
    document.body,
  );
};

// ---------------------------------------------------------------------------
// Mobile — inline expand (+) button, placed directly before/after a selection
// ---------------------------------------------------------------------------

const InlineExpandButton: React.FC<{
  side: 'left' | 'right';
  onExpand: () => void;
}> = ({ side, onExpand }) => (
  <button
    data-voice-badge
    type="button"
    onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); onExpand(); }}
    aria-label={side === 'left' ? 'Auswahl nach links erweitern' : 'Auswahl nach rechts erweitern'}
    className={cn(
      'inline-flex items-center justify-center align-middle select-none',
      'h-5 w-5 rounded-full border font-bold text-xs',
      'bg-accent-violet/20 border-accent-violet/50 text-accent-violet',
      'active:bg-accent-violet/40 transition-colors touch-none',
      side === 'left' ? 'mr-0.5' : 'ml-0.5',
    )}
  >
    +
  </button>
);

// ---------------------------------------------------------------------------
// Mobile — sentence trigger button
// ---------------------------------------------------------------------------

const SentenceTriggerButton: React.FC<{
  offset: number;
  onTrigger: (offset: number) => void;
}> = ({ offset, onTrigger }) => (
  <button
    data-voice-badge
    type="button"
    onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); onTrigger(offset); }}
    aria-label="Satz auswählen"
    className={cn(
      'inline-block align-middle select-none mx-0.5',
      'h-4 w-4 rounded-full',
      'bg-surface border border-border text-text-muted',
      'text-[9px] leading-none',
      'hover:bg-highlight-hover hover:border-accent-violet hover:text-accent-violet',
      'transition-colors',
    )}
  >
    •
  </button>
);

// ---------------------------------------------------------------------------
// Mobile — inline expand (+) buttons flanking the pending selection
// ---------------------------------------------------------------------------


/**
 * Minimalist hover-edge drag handle. Invisible at rest — a thin vertical line
 * in the speaker's highlighter color fades in on hover of the 14px hit-zone,
 * and stays pinned while this boundary is being dragged (so the line doesn't
 * disappear when the cursor strays off the hit-zone mid-drag).
 *
 * `data-voice-badge` marker excludes the handle from character-offset counting
 * in `getCharOffset()` — the handle itself is not prose.
 */
const ResizeHandle: React.FC<{
  side: 'left' | 'right';
  forceVisible: boolean;
  highlighterRgb: string;
  onMouseDown: (e: React.MouseEvent) => void;
}> = ({ side, forceVisible, highlighterRgb, onMouseDown }) => (
  <span
    data-voice-badge
    onMouseDown={onMouseDown}
    role="separator"
    aria-label={side === 'left' ? 'Linke Grenze verschieben' : 'Rechte Grenze verschieben'}
    // 14px hit-zone, pulled half its width outward with a negative margin so
    // the line (centered inside the hit-zone) lands exactly on the segment's
    // bg edge. The hit-zone straddles that edge — half outside, half inside
    // — which keeps the grab area comfortable while the visual line stays
    // on the edge. `-translate-y-px` nudges it up so the visible line sits
    // visually centered on the x-height of the surrounding text rather than
    // hanging slightly below it (which `align-middle` tends to do).
    className={cn(
      'relative inline-block align-middle select-none',
      'w-[14px] h-[21px] -translate-y-px',
      'cursor-ew-resize',
      side === 'left' ? '-ml-[7px]' : '-mr-[7px]',
    )}
  >
    {/*
      iOS-style boundary handle: a slim vertical line with a small dot anchored
      at one end. Left handle gets the dot on top, right handle on the bottom —
      mirrored, so the pair visually frames the selection. Both the line and
      the dot share a single opacity transition so they appear/disappear as one
      element on hover / during drag.
    */}
    <span
      className={cn(
        'absolute inset-0',
        'opacity-0 group-hover:opacity-100',
        forceVisible && 'opacity-100',
        'transition-opacity duration-150',
      )}
    >
      <span
        style={{ backgroundColor: `rgb(${highlighterRgb} / 0.9)` }}
        className={cn(
          'absolute inset-y-[2px] left-1/2 -translate-x-1/2',
          'w-[2.5px] rounded-full',
        )}
      />
      <span
        style={{ backgroundColor: `rgb(${highlighterRgb} / 0.9)` }}
        className={cn(
          'absolute left-1/2 -translate-x-1/2',
          'w-[6px] h-[6px] rounded-full',
          side === 'left' ? 'top-0' : 'bottom-0',
        )}
      />
    </span>
  </span>
);
