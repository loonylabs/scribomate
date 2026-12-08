/**
 * Story Card Export Utility
 *
 * Exports StoryCard component as PNG using html-to-image.
 * Optimized for social media sharing (1:1 or 4:5 aspect ratio).
 *
 * Note: Using html-to-image instead of html2canvas because it supports
 * modern CSS color functions (lab, oklch, etc.) that Tailwind CSS 4 uses.
 */

import { toPng, toBlob } from 'html-to-image';
import { logger } from '@/lib/logging';

/**
 * Export a DOM element to PNG blob
 *
 * @param element - The DOM element to export
 * @param options - Export options
 * @returns Promise<Blob> - The PNG blob
 */
export async function exportStoryCardToPng(
  element: HTMLElement,
  options: {
    scale?: number;
    backgroundColor?: string;
    filename?: string;
  } = {}
): Promise<Blob | null> {
  const {
    scale = 2,
    backgroundColor = '#1a1a2e',
  } = options;

  try {
    const blob = await toBlob(element, {
      backgroundColor,
      pixelRatio: scale,
      cacheBust: true,
      // Skip external fonts to avoid CORS issues with Google Fonts
      // System fonts and local fonts will still work
      skipFonts: true,
      // Filter out problematic elements
      filter: (node) => {
        // Skip hidden elements
        if (node instanceof HTMLElement && node.style.display === 'none') {
          return false;
        }
        return true;
      },
    });

    return blob;
  } catch (error) {
    logger.error('Failed to export story card', { context: 'exportStoryCard', error: String(error) });
    return null;
  }
}

/**
 * Download a blob as a file
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Export and download story card as PNG
 */
export async function exportAndDownloadStoryCard(
  element: HTMLElement,
  title: string = 'story-preview'
): Promise<boolean> {
  const blob = await exportStoryCardToPng(element);

  if (!blob) {
    return false;
  }

  // Generate filename with timestamp
  const timestamp = new Date().toISOString().slice(0, 10);
  const sanitizedTitle = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const filename = `${sanitizedTitle}-${timestamp}.png`;

  downloadBlob(blob, filename);
  return true;
}

/**
 * Export element directly to data URL (for preview)
 */
export async function exportToDataUrl(
  element: HTMLElement,
  options: {
    scale?: number;
    backgroundColor?: string;
  } = {}
): Promise<string | null> {
  const {
    scale = 2,
    backgroundColor = '#1a1a2e',
  } = options;

  try {
    const dataUrl = await toPng(element, {
      backgroundColor,
      pixelRatio: scale,
      cacheBust: true,
      // Skip external fonts to avoid CORS issues
      skipFonts: true,
    });

    return dataUrl;
  } catch (error) {
    logger.error('Failed to export to data URL', { context: 'exportStoryCard', error: String(error) });
    return null;
  }
}

export default exportStoryCardToPng;
