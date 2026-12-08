/**
 * composeCanvas - Pure drawing helpers for thumbnail composition.
 *
 * Extracted from ThumbnailComposeTab so Stage and the high-res export can
 * share identical render output.
 */

import { drawOverlayPreset, type OverlayPresetId } from '@/lib/config/thumbnail';
import type { ThumbnailTextConfig } from '@/types/series.types';

const SUBTITLE_RATIO = 0.65;
const REFERENCE_WIDTH = 1280;

export interface ImageTransform {
  zoom: number;
  offsetX: number;
  offsetY: number;
}

export const DEFAULT_IMAGE_TRANSFORM: ImageTransform = { zoom: 1, offsetX: 0, offsetY: 0 };

export const ASPECT_DIMENSIONS: Record<string, { width: number; height: number }> = {
  '16:9': { width: 1280, height: 720 },
  '1:1': { width: 1080, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
  '3:4': { width: 900, height: 1200 },
};

function buildFontString(weight: string, size: number, fontFamily?: string): string {
  const family = fontFamily ? `"${fontFamily}", sans-serif` : 'sans-serif';
  return `${weight} ${size}px ${family}`;
}

export function drawImageCoverFit(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  canvasWidth: number,
  canvasHeight: number,
  transform: ImageTransform = DEFAULT_IMAGE_TRANSFORM,
): void {
  const imgAspect = img.width / img.height;
  const canvasAspect = canvasWidth / canvasHeight;
  let sx = 0, sy = 0, sw = img.width, sh = img.height;
  if (imgAspect > canvasAspect) {
    sw = img.height * canvasAspect;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / canvasAspect;
    sy = (img.height - sh) / 2;
  }

  if (transform.zoom !== 1) {
    const zoomedSw = sw / transform.zoom;
    const zoomedSh = sh / transform.zoom;
    sx += (sw - zoomedSw) / 2;
    sy += (sh - zoomedSh) / 2;
    sw = zoomedSw;
    sh = zoomedSh;
  }

  const offsetScale = img.width / canvasWidth;
  sx += transform.offsetX * offsetScale;
  sy += transform.offsetY * offsetScale;

  sx = Math.max(0, Math.min(sx, img.width - sw));
  sy = Math.max(0, Math.min(sy, img.height - sh));

  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvasWidth, canvasHeight);
}

export function drawTextOnCanvas(
  ctx: CanvasRenderingContext2D,
  config: ThumbnailTextConfig,
  titleText: string,
  subtitleText: string,
  width: number,
  height: number,
  textAlign: 'left' | 'center' | 'right' = 'center',
  skipBackground = false,
): void {
  if (!titleText && !subtitleText) return;

  const scale = width / REFERENCE_WIDTH;
  const sizes = {
    title: Math.round(config.size * scale),
    subtitle: Math.round(config.size * SUBTITLE_RATIO * scale),
  };
  const padding = Math.round(24 * scale);
  const lineGap = Math.round(8 * scale);
  const fontFamily = config.fontFamily;

  const titleLines = titleText ? titleText.split('\n') : [];
  const subtitleLines = subtitleText ? subtitleText.split('\n') : [];

  ctx.font = buildFontString('bold', sizes.title, fontFamily);
  const titleLineWidths = titleLines.map((line) => ctx.measureText(line).width);
  ctx.font = buildFontString('normal', sizes.subtitle, fontFamily);
  const subtitleLineWidths = subtitleLines.map((line) => ctx.measureText(line).width);

  const blockWidth = Math.max(...titleLineWidths, ...subtitleLineWidths, 0);
  const titleBlockHeight =
    titleLines.length * sizes.title + Math.max(0, titleLines.length - 1) * lineGap * 0.5;
  const subtitleBlockHeight =
    subtitleLines.length * sizes.subtitle + Math.max(0, subtitleLines.length - 1) * lineGap * 0.5;
  const blockHeight =
    (titleLines.length > 0 ? titleBlockHeight : 0) +
    (subtitleLines.length > 0 ? subtitleBlockHeight : 0) +
    (titleLines.length > 0 && subtitleLines.length > 0 ? lineGap : 0);

  const pos = config.position;
  const [vAlign, hAlign] = pos.split('-') as [string, string];

  let y: number;
  if (vAlign === 'top') y = padding + sizes.title;
  else if (vAlign === 'bottom') y = height - blockHeight - padding + sizes.title;
  else y = (height - blockHeight) / 2 + sizes.title;

  const effectiveAlign =
    config.textAlign || textAlign || (hAlign === 'left' ? 'left' : hAlign === 'right' ? 'right' : 'center');
  let x: number;
  if (effectiveAlign === 'left') {
    x = padding;
    ctx.textAlign = 'left';
  } else if (effectiveAlign === 'right') {
    x = width - padding;
    ctx.textAlign = 'right';
  } else {
    x = width / 2;
    ctx.textAlign = 'center';
  }

  if (config.offset) {
    x += Math.round(config.offset.x * scale);
    y += Math.round(config.offset.y * scale);
  }

  if (config.background.enabled && !skipBackground) {
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = config.background.color;
    let boxX: number;
    if (ctx.textAlign === 'left') boxX = x - padding / 2;
    else if (ctx.textAlign === 'right') boxX = x - blockWidth - padding / 2;
    else boxX = x - blockWidth / 2 - padding / 2;
    ctx.fillRect(boxX, y - sizes.title - padding / 4, blockWidth + padding, blockHeight + padding / 2);
    ctx.restore();
  }

  const drawStyledText = (text: string, font: string, fillColor: string, tx: number, ty: number) => {
    ctx.font = font;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = effectiveAlign;

    if (config.shadow?.enabled) {
      ctx.shadowColor = config.shadow.color;
      ctx.shadowBlur = config.shadow.blur * scale;
      ctx.shadowOffsetX = config.shadow.offsetX * scale;
      ctx.shadowOffsetY = config.shadow.offsetY * scale;
    } else {
      ctx.shadowColor = 'transparent';
    }

    if (config.outline?.enabled && config.outline.width > 0) {
      ctx.strokeStyle = config.outline.color;
      ctx.lineWidth = config.outline.width * 2 * scale;
      ctx.lineJoin = 'round';
      ctx.strokeText(text, tx, ty);
    }

    ctx.fillStyle = fillColor;
    ctx.fillText(text, tx, ty);
    ctx.shadowColor = 'transparent';
  };

  let currentY = y;
  if (titleLines.length > 0) {
    const titleFont = buildFontString('bold', sizes.title, fontFamily);
    for (const line of titleLines) {
      drawStyledText(line, titleFont, config.titleColor, x, currentY);
      currentY += sizes.title + lineGap * 0.5;
    }
    currentY -= lineGap * 0.5;
  }

  if (subtitleLines.length > 0) {
    if (titleLines.length > 0) currentY += lineGap;
    currentY +=
      sizes.subtitle * 0.7 -
      (titleLines.length > 0 ? sizes.title * 0.7 : 0) +
      (titleLines.length > 0 ? sizes.title * 0.3 : 0);
    const subtitleFont = buildFontString('normal', sizes.subtitle, fontFamily);
    for (const line of subtitleLines) {
      drawStyledText(line, subtitleFont, config.subtitleColor, x, currentY);
      currentY += sizes.subtitle + lineGap * 0.5;
    }
  }

  ctx.textAlign = 'start';
}

export interface ComposeRenderInput {
  image: HTMLImageElement | null;
  canvasWidth: number;
  canvasHeight: number;
  imageTransform: ImageTransform;
  overlayPresetId: OverlayPresetId | null;
  overlayColor: string;
  overlayOpacity: number;
  textConfig: ThumbnailTextConfig;
  titleText: string;
  subtitleText: string;
  textAlign?: 'left' | 'center' | 'right';
}

export function renderComposeToCanvas(ctx: CanvasRenderingContext2D, input: ComposeRenderInput): void {
  ctx.fillStyle = '#1a1a2e';
  ctx.fillRect(0, 0, input.canvasWidth, input.canvasHeight);

  if (input.image) {
    drawImageCoverFit(ctx, input.image, input.canvasWidth, input.canvasHeight, input.imageTransform);
  }

  if (input.overlayPresetId) {
    drawOverlayPreset(
      ctx,
      input.overlayPresetId,
      input.overlayColor,
      input.overlayOpacity,
      input.canvasWidth,
      input.canvasHeight,
    );
  }

  drawTextOnCanvas(
    ctx,
    input.textConfig,
    input.titleText,
    input.subtitleText,
    input.canvasWidth,
    input.canvasHeight,
    input.textAlign,
    !!input.overlayPresetId,
  );
}
