/**
 * Inline-Mention parser for adventure narration.
 *
 * Replaces the legacy `mentionedEntities: string[]` array + regex-rebuild
 * pattern. The LLM now marks entities inline in the narration text using
 * `[[id|displayText]]` markers — single source of truth, no reverse
 * lookup against skeleton display names, no German-declension trap.
 *
 *   id          = skeleton entity id (NPC, item, interactable, or
 *                 '__player_self__'). No '[', ']', or '|'.
 *   displayText = the natural word form the LLM chose (declined,
 *                 with article, etc.). No '[' or ']'.
 *
 * Frontend parses markers → clickable Hotspots. Server sanitises
 * markers against the skeleton (invalid ids get stripped, displayText
 * is preserved). Build-phase also produces markers in static skeleton
 * texts (canned LOOK responses, gate messages, dare/use narrations).
 */
import { PLAYER_SELF_TARGET_ID } from '@/shared/types/adventure.types';
import type { AdventureSkeleton } from '@/shared/types/adventure.types';

export const MENTION_MARKER_REGEX = /\[\[([^\[\]|]+)\|([^\[\]]+)\]\]/g;

/**
 * Minigame-marker id format: `minigame:<type>:<contextId>` where
 * type ∈ {ix, self}. Used by the adventure-narration flow to render
 * a click-to-open marker for a pre-game / retry minigame trigger.
 */
const MINIGAME_PREFIX = 'minigame:';
export type MinigameMarkerContextType = 'ix' | 'self';
const MINIGAME_VALID_TYPES: readonly MinigameMarkerContextType[] = ['ix', 'self'];

export type MentionSegment =
  | { kind: 'text'; text: string }
  | { kind: 'mention'; id: string; text: string }
  | {
      kind: 'minigame';
      contextType: MinigameMarkerContextType;
      contextId: string;
      text: string;
    };

interface ParsedMinigameId {
  contextType: MinigameMarkerContextType;
  contextId: string;
}

/**
 * Parse a marker-id payload of the shape `minigame:<type>:<id>` into its
 * components. Returns null if the prefix is missing, the type isn't in
 * the whitelist, or the contextId is empty. Caller treats null as
 * "this is a regular entity marker, not a minigame marker".
 */
function parseMinigameMarkerId(id: string): ParsedMinigameId | null {
  if (!id.startsWith(MINIGAME_PREFIX)) return null;
  const body = id.slice(MINIGAME_PREFIX.length);
  const colonIndex = body.indexOf(':');
  if (colonIndex <= 0) return null;
  const type = body.slice(0, colonIndex);
  const contextId = body.slice(colonIndex + 1).trim();
  if (!contextId) return null;
  if (!MINIGAME_VALID_TYPES.includes(type as MinigameMarkerContextType)) return null;
  return { contextType: type as MinigameMarkerContextType, contextId };
}

/**
 * Build the canonical marker id for a minigame trigger. Helper for the
 * server-side narration composer in turnEngine (emitPreGameTurn) and
 * the retry-marker append after a fail outcome.
 */
export function buildMinigameMarkerId(
  contextType: MinigameMarkerContextType,
  contextId: string,
): string {
  return `${MINIGAME_PREFIX}${contextType}:${contextId}`;
}

/**
 * Parse a narration text containing zero or more `[[id|displayText]]`
 * markers into a flat segment list for rendering. Unmatched runs of
 * text become 'text' segments; markers become 'mention' segments with
 * their id and displayText. Malformed markers (missing pipe, empty
 * id, empty displayText) stay as plain text.
 */
export function parseInlineMentions(text: string): MentionSegment[] {
  if (!text) return [];

  const segments: MentionSegment[] = [];
  let cursor = 0;

  for (const match of text.matchAll(MENTION_MARKER_REGEX)) {
    const start = match.index;
    if (start === undefined) continue;
    const id = match[1].trim();
    const display = match[2].trim();
    if (!id || !display) continue;

    if (start > cursor) {
      segments.push({ kind: 'text', text: text.slice(cursor, start) });
    }

    if (id.startsWith(MINIGAME_PREFIX)) {
      const minigame = parseMinigameMarkerId(id);
      if (minigame) {
        segments.push({
          kind: 'minigame',
          contextType: minigame.contextType,
          contextId: minigame.contextId,
          text: display,
        });
      } else {
        // Malformed minigame marker (unknown type / empty contextId) →
        // render as plain text, preserve original markup so it's visible.
        segments.push({ kind: 'text', text: match[0] });
      }
    } else {
      segments.push({ kind: 'mention', id, text: display });
    }
    cursor = start + match[0].length;
  }

  if (cursor < text.length) {
    segments.push({ kind: 'text', text: text.slice(cursor) });
  }
  return segments;
}

/**
 * Extract entity ids in the order they appear in the text. Duplicates
 * are preserved — callers that need uniqueness should dedupe themselves.
 * Used by turnEngine to feed `collectDiscoveredInteractableIds`.
 *
 * Minigame markers (`minigame:<type>:<id>`) are intentionally excluded:
 * they represent click-to-open game triggers, not skeleton entities,
 * and feeding their pseudo-ids into entity-discovery would produce
 * spurious unknown-id warnings.
 */
export function extractMentionIds(text: string): string[] {
  if (!text) return [];
  const ids: string[] = [];
  for (const match of text.matchAll(MENTION_MARKER_REGEX)) {
    const id = match[1].trim();
    const display = match[2].trim();
    if (!id || !display) continue;
    if (id.startsWith(MINIGAME_PREFIX)) continue;
    ids.push(id);
  }
  return ids;
}

/**
 * Replace every marker with its displayText. Used for TTS, search
 * indexing, and any path that wants the natural-language text without
 * markup. Malformed markers pass through untouched (they were never
 * markers to begin with).
 */
export function stripMentionMarkers(text: string): string {
  if (!text) return text;
  return text.replace(MENTION_MARKER_REGEX, (_full, id: string, display: string) => {
    const cleanId = id.trim();
    const cleanDisplay = display.trim();
    if (!cleanId || !cleanDisplay) return _full;
    return display;
  });
}

/**
 * Server-side validator. Walks the markers, drops markup whose id is
 * unknown to the skeleton (the displayText stays — the player still
 * sees the LLM's wording, just without a clickable hotspot). Returns
 * the sanitised text plus the list of valid ids that survived.
 *
 * Validity rules:
 *   - id ∈ skeleton.items ∪ skeleton.npcs ∪ all interactable ids ∪
 *     {PLAYER_SELF_TARGET_ID}
 *   - displayText must be non-empty after trimming
 */
export function sanitizeMentionMarkers(
  text: string,
  skeleton: AdventureSkeleton,
): { text: string; validIds: string[] } {
  if (!text) return { text, validIds: [] };

  const knownEntityIds = collectKnownEntityIds(skeleton);
  const knownMinigameIds = collectKnownMinigameContextIds(skeleton);
  const validIds: string[] = [];

  const sanitised = text.replace(
    MENTION_MARKER_REGEX,
    (_full, rawId: string, rawDisplay: string) => {
      const id = rawId.trim();
      const display = rawDisplay.trim();
      if (!id || !display) return rawDisplay;

      if (id.startsWith(MINIGAME_PREFIX)) {
        const minigame = parseMinigameMarkerId(id);
        if (!minigame) return display;
        const key = `${minigame.contextType}:${minigame.contextId}`;
        if (!knownMinigameIds.has(key)) return display;
        // Minigame markers are emitted by the engine, not the LLM, so they
        // don't feed entity-discovery — keep markup, don't push to validIds.
        return _full;
      }

      if (!knownEntityIds.has(id)) return display;
      validIds.push(id);
      return _full;
    },
  );

  return { text: sanitised, validIds };
}

function collectKnownEntityIds(skeleton: AdventureSkeleton): Set<string> {
  const ids = new Set<string>();
  ids.add(PLAYER_SELF_TARGET_ID);
  for (const item of skeleton.items) ids.add(item.id);
  for (const npc of skeleton.npcs) ids.add(npc.id);
  for (const loc of skeleton.locations) {
    for (const ix of loc.interactables) ids.add(ix.id);
  }
  return ids;
}

/**
 * Collect minigame context-ids in `<type>:<id>` form for every dare in
 * the skeleton whose `kind === 'minigame'`. Used by the sanitiser to
 * keep engine-emitted minigame markers in the narration; markers
 * pointing to non-existent dares collapse to plain display text.
 */
function collectKnownMinigameContextIds(skeleton: AdventureSkeleton): Set<string> {
  const ids = new Set<string>();
  for (const loc of skeleton.locations) {
    for (const ix of loc.interactables) {
      if (ix.dare?.kind === 'minigame') ids.add(`ix:${ix.id}`);
    }
  }
  for (const dare of skeleton.playerSelf?.dares ?? []) {
    if (dare.kind === 'minigame') ids.add(`self:${dare.id}`);
  }
  return ids;
}
