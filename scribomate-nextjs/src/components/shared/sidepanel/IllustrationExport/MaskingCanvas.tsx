'use client';

/**
 * MaskingCanvas — interactive canvas for painting inpainting masks on images.
 *
 * The user loads a source image, paints white strokes over areas to regenerate,
 * and exports a base64 mask PNG (white = regenerate, black = preserve).
 *
 * Controls:
 * - Paint: click/drag with mouse or touch
 * - Brush size: adjustable slider
 * - Undo: reverts last stroke
 * - Clear: resets mask to fully black (preserve all)
 * - Export: returns mask as base64 PNG string via onMaskChange callback
 */

import React, { useRef, useEffect, useState, useCallback } from 'react';
import { Undo2, Trash2, Brush, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useGDriveMedia } from '@/lib/hooks/media/useGDriveMedia';
import { mediaRefFromProxyUrl } from '@/lib/storage/mediaRefFromProxyUrl';

interface MaskingCanvasProps {
  /** Source image URL to display as background */
  imageUrl: string;
  /** Called whenever the mask changes — passes base64 PNG string (data URI stripped) */
  onMaskChange: (maskBase64: string | null) => void;
  /** Whether interactions are disabled (e.g., while generating) */
  disabled?: boolean;
  className?: string;
}

const DEFAULT_BRUSH_SIZE = 32;
const HISTORY_LIMIT = 20;

export function MaskingCanvas({ imageUrl, onMaskChange, disabled, className }: MaskingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Resolve the incoming GDrive fileId / proxy URL to a blob URL via the
  // shared cache. The canvas loads this URL into a `new Image()` internally
  // (not the DOM <img>), so we need a directly-fetchable URL — not a bare
  // fileId. External/Supabase URLs pass through unchanged.
  const resolvedMediaRef = mediaRefFromProxyUrl(imageUrl, 'section-image');
  const { blobUrl: resolvedBlobUrl } = useGDriveMedia(resolvedMediaRef);
  const effectiveImageUrl = resolvedBlobUrl ?? (resolvedMediaRef ? null : imageUrl);

  const [brushSize, setBrushSize] = useState(DEFAULT_BRUSH_SIZE);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasMask, setHasMask] = useState(false);
  const [canUndo, setCanUndo] = useState(false);

  // History for undo: array of ImageData snapshots
  const historyRef = useRef<ImageData[]>([]);
  // Track whether we pushed a pre-stroke snapshot for the current stroke
  const strokeStartedRef = useRef(false);

  // ── Canvas initialization ────────────────────────────────────────────────

  const initCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || !effectiveImageUrl) return;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      // Size canvas to match rendered container width, maintain aspect ratio
      const containerWidth = container.clientWidth;
      const scale = containerWidth / img.naturalWidth;
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.style.width = `${containerWidth}px`;
      canvas.style.height = `${img.naturalHeight * scale}px`;

      // Fill mask black (preserve all) — image is rendered via CSS background
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = 'black';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      historyRef.current = [];
      setCanUndo(false);
      setHasMask(false);
      onMaskChange(null);
    };
    img.src = effectiveImageUrl;
  }, [effectiveImageUrl, onMaskChange]);

  useEffect(() => {
    initCanvas();
  }, [initCanvas]);

  // ── Coordinate helpers ───────────────────────────────────────────────────

  const getCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  };

  // ── Drawing ──────────────────────────────────────────────────────────────

  const paintAt = (x: number, y: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx || !canvas) return;

    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'white';
    ctx.beginPath();
    ctx.arc(x, y, brushSize / 2, 0, Math.PI * 2);
    ctx.fill();
  };

  const pushHistory = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx || !canvas) return;

    const snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const history = historyRef.current;
    if (history.length >= HISTORY_LIMIT) history.shift();
    history.push(snapshot);
    setCanUndo(true);
  };

  const startDrawing = (x: number, y: number) => {
    if (disabled) return;
    pushHistory();
    strokeStartedRef.current = true;
    setIsDrawing(true);
    paintAt(x, y);
    exportMask();
  };

  const continueDrawing = (x: number, y: number) => {
    if (!isDrawing || disabled) return;
    paintAt(x, y);
    exportMask();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
    strokeStartedRef.current = false;
  };

  // ── Export ───────────────────────────────────────────────────────────────

  const exportMask = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Check if any white pixels exist (mask is non-empty)
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const hasWhite = Array.from({ length: data.length / 4 }, (_, i) => data[i * 4]).some((r) => r > 10);

    setHasMask(hasWhite);

    if (hasWhite) {
      // Strip data URI prefix — caller wants raw base64
      const dataUrl = canvas.toDataURL('image/png');
      onMaskChange(dataUrl.split(',')[1]);
    } else {
      onMaskChange(null);
    }
  }, [onMaskChange]);

  // ── Undo / Clear ─────────────────────────────────────────────────────────

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx || !canvas) return;

    const history = historyRef.current;
    if (!history.length) return;

    const prev = history.pop()!;
    ctx.putImageData(prev, 0, 0);
    setCanUndo(history.length > 0);
    exportMask();
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx || !canvas) return;

    pushHistory();
    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setHasMask(false);
    onMaskChange(null);
  };

  // ── Mouse events ─────────────────────────────────────────────────────────

  const onMouseDown = (e: React.MouseEvent) => {
    const { x, y } = getCanvasCoords(e.clientX, e.clientY);
    startDrawing(x, y);
  };

  const onMouseMove = (e: React.MouseEvent) => {
    const { x, y } = getCanvasCoords(e.clientX, e.clientY);
    continueDrawing(x, y);
  };

  const onMouseUp = () => stopDrawing();
  const onMouseLeave = () => stopDrawing();

  // ── Touch events ─────────────────────────────────────────────────────────

  const onTouchStart = (e: React.TouchEvent) => {
    e.preventDefault();
    const touch = e.touches[0];
    const { x, y } = getCanvasCoords(touch.clientX, touch.clientY);
    startDrawing(x, y);
  };

  const onTouchMove = (e: React.TouchEvent) => {
    e.preventDefault();
    const touch = e.touches[0];
    const { x, y } = getCanvasCoords(touch.clientX, touch.clientY);
    continueDrawing(x, y);
  };

  const onTouchEnd = () => stopDrawing();

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <div className={cn('space-y-2', className)}>
      {/* Toolbar */}
      <div className="flex items-center gap-3 flex-wrap">
        {/* Brush size */}
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <Brush className="w-3.5 h-3.5 text-text-muted flex-shrink-0" />
          <input
            type="range"
            min={8}
            max={80}
            value={brushSize}
            onChange={(e) => setBrushSize(Number(e.target.value))}
            disabled={disabled}
            className="flex-1 accent-violet-500 h-1.5"
          />
          <span className="text-[10px] text-text-muted w-6 text-right flex-shrink-0">{brushSize}</span>
        </div>

        {/* Undo */}
        <button
          onClick={handleUndo}
          disabled={!canUndo || disabled}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs text-text-secondary border border-border
                     hover:bg-highlight-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          title="Undo last stroke"
        >
          <Undo2 className="w-3.5 h-3.5" />
          Undo
        </button>

        {/* Clear */}
        <button
          onClick={handleClear}
          disabled={!hasMask || disabled}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs text-text-secondary border border-border
                     hover:bg-danger/10 hover:border-danger/30 hover:text-danger
                     disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          title="Clear mask"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Clear
        </button>
      </div>

      {/* Canvas container */}
      <div
        ref={containerRef}
        className={cn(
          'relative rounded-lg overflow-hidden border border-border',
          disabled ? 'cursor-not-allowed' : 'cursor-crosshair',
        )}
        style={{ lineHeight: 0 }}
      >
        {/* Source image as background — blob-resolved for GDrive refs so
            the internal `new Image()` in initCanvas can actually load it. */}
        {effectiveImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- canvas needs a real <img> element for size calculations.
          <img
            // eslint-disable-next-line no-restricted-syntax -- effectiveImageUrl is a resolved blob URL from useGDriveMedia above.
            src={effectiveImageUrl}
            alt="Source image for masking"
            className="w-full block pointer-events-none select-none"
            draggable={false}
          />
        ) : (
          <div className="w-full aspect-square bg-surface flex items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-text-muted" />
          </div>
        )}

        {/* Mask canvas — overlaid with mix-blend-mode so white areas show as tint */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full"
          style={{
            mixBlendMode: 'multiply',
            opacity: 0.55,
          }}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={onMouseLeave}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
        />

        {/* Hint overlay when mask is empty */}
        {!hasMask && !disabled && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="bg-black/50 text-white text-xs px-3 py-1.5 rounded-full backdrop-blur-sm">
              Paint over areas to regenerate
            </div>
          </div>
        )}
      </div>

      {/* Mask legend */}
      <div className="flex items-center gap-4 text-[10px] text-text-muted">
        <span className="flex items-center gap-1">
          <span className="inline-block w-3 h-3 rounded-full bg-white border border-border" />
          Painted = regenerate
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block w-3 h-3 rounded-full bg-black border border-border" />
          Unpainted = preserve
        </span>
      </div>
    </div>
  );
}
