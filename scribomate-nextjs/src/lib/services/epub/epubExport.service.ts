/**
 * EPUB Export Service
 *
 * Generates a Fixed-Layout EPUB 3.0 file from an EpubBookLayout.
 * Uses JSZip for packaging, sharp for image compression,
 * and Puppeteer to render each page as a JPEG screenshot for pixel-perfect output.
 *
 * EPUB structure:
 * - mimetype (uncompressed, first entry)
 * - META-INF/container.xml
 * - OEBPS/content.opf (manifest + spine)
 * - OEBPS/toc.ncx (EPUB 2 compat)
 * - OEBPS/toc.xhtml (EPUB 3 NAV)
 * - OEBPS/images/ (rendered page screenshots + cover)
 * - OEBPS/pages/ (minimal image-wrapper XHTML)
 *
 * @since KDP EPUB Publishing Feature v1.0
 * @updated v2.0 — Image-based rendering via Puppeteer
 */

import JSZip from 'jszip';
import sharp from 'sharp';
import { randomUUID } from 'crypto';
import { logger } from '@/lib/logging';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import type { EpubBookLayout, EpubPage } from '@/shared/types/tti.layout.types';
import { generateContainerXML, generateOPF, generateNCX, generateNAV } from './epubStructure';
import { getPageImageFilename } from './epubTemplates';
import { generateImagePageXHTML, generateImageCoverXHTML } from './epubImagePageTemplates';
import { renderPagesAsImages } from './epubPageRenderer';

const LOG_PREFIX = '[EPUB Export]';

// ============================================
// TYPES
// ============================================

export interface GenerateEPUBInput {
  bookId: string;
  userId: string;
  title: string;
  author: string;
  language: 'de' | 'en';
  layout: EpubBookLayout;
}

export interface GenerateEPUBResult {
  buffer: Buffer;
  pageCount: number;
  imageCount: number;
  hasCover: boolean;
}

// ============================================
// IMAGE HANDLING
// ============================================

/**
 * Download an image from a URL and return as Buffer.
 */
async function downloadImage(url: string): Promise<Buffer> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download image: ${response.status} ${response.statusText}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

/**
 * Compress an image using sharp for EPUB embedding.
 */
async function compressImage(
  buffer: Buffer,
  options: { maxWidth: number; quality: number }
): Promise<Buffer> {
  return sharp(buffer)
    .resize({ width: options.maxWidth, withoutEnlargement: true })
    .jpeg({ quality: options.quality, mozjpeg: true })
    .toBuffer();
}

/**
 * Apply image customization (zoom + focal point) via server-side Sharp processing.
 *
 * - zoom > 100%: Crop to a smaller viewport (100/zoom), positioned by focal point
 * - zoom === 100%: No processing needed (CSS object-position handles focal point)
 *
 * Zoom minimum is 100% (cover = container filled, no letterboxing).
 * Values above 100% crop into a smaller region of the image.
 */
export async function applyImageCustomization(
  buffer: Buffer,
  options: { imageZoom?: number; focalPoint?: { x: number; y: number } }
): Promise<Buffer> {
  const zoom = options.imageZoom ?? 100;
  if (zoom <= 100) return buffer;

  const metadata = await sharp(buffer).metadata();
  const width = metadata.width ?? 1024;
  const height = metadata.height ?? 1024;

  const fp = options.focalPoint ?? { x: 50, y: 50 };

  // Zoom in: crop to a smaller region
  const cropRatio = 100 / zoom;
  const cropW = Math.round(width * cropRatio);
  const cropH = Math.round(height * cropRatio);

  // Position crop region using focal point
  let left = Math.round((fp.x / 100) * width - cropW / 2);
  let top = Math.round((fp.y / 100) * height - cropH / 2);

  // Clamp to image bounds
  left = Math.max(0, Math.min(width - cropW, left));
  top = Math.max(0, Math.min(height - cropH, top));

  return sharp(buffer)
    .extract({ left, top, width: cropW, height: cropH })
    .toBuffer();
}

/**
 * Download and compress all images from the layout.
 * Returns a Map of filename → compressed Buffer.
 */
async function downloadAndCompressImages(
  layout: EpubBookLayout
): Promise<Map<string, Buffer>> {
  const imageMap = new Map<string, Buffer>();
  const { quality, maxWidth } = EXPORT_CONFIG.epubImageCompression;

  // Cover image (higher quality, no size constraint)
  if (layout.coverImageUrl) {
    try {
      const coverBuffer = await downloadImage(layout.coverImageUrl);
      const compressed = await sharp(coverBuffer)
        .jpeg({ quality: 95, mozjpeg: true })
        .toBuffer();
      imageMap.set('cover.jpg', compressed);
      logger.info(`${LOG_PREFIX} Cover image downloaded`, {
        context: 'downloadAndCompressImages',
        metadata: { size: compressed.length },
      });
    } catch (err) {
      logger.warn(`${LOG_PREFIX} Failed to download cover image`, {
        context: 'downloadAndCompressImages',
        metadata: { error: err instanceof Error ? err.message : 'Unknown' },
      });
    }
  }

  // Page images (customized + compressed for Kindle)
  const downloadPromises = layout.pages
    .filter((page) => page.imageUrl)
    .map(async (page) => {
      const filename = getPageImageFilename(page);
      if (!filename) return;

      try {
        let buffer = await downloadImage(page.imageUrl!);
        buffer = await applyImageCustomization(buffer, {
          imageZoom: page.imageZoom,
          focalPoint: page.focalPoint,
        });
        const compressed = await compressImage(buffer, { maxWidth, quality });
        imageMap.set(filename, compressed);
      } catch (err) {
        logger.warn(`${LOG_PREFIX} Failed to download page image`, {
          context: 'downloadAndCompressImages',
          metadata: {
            pageNumber: page.pageNumber,
            error: err instanceof Error ? err.message : 'Unknown',
          },
        });
      }
    });

  // Download with concurrency limit of 5
  const CONCURRENCY = 5;
  for (let i = 0; i < downloadPromises.length; i += CONCURRENCY) {
    await Promise.all(downloadPromises.slice(i, i + CONCURRENCY));
  }

  logger.info(`${LOG_PREFIX} Images downloaded`, {
    context: 'downloadAndCompressImages',
    metadata: { total: imageMap.size },
  });

  return imageMap;
}

// ============================================
// EPUB GENERATION
// ============================================

/**
 * Generate a complete Fixed-Layout EPUB 3.0 file.
 *
 * Pipeline:
 * 1. Download source images + apply Sharp customization (zoom/focal)
 * 2. Render pages as JPEG screenshots via Puppeteer (pixel-perfect)
 * 3. Package rendered images + minimal XHTML wrappers into EPUB ZIP
 */
export async function generateEPUB(input: GenerateEPUBInput): Promise<GenerateEPUBResult> {
  const { layout, title, author, language } = input;
  const bookUUID = randomUUID();
  const zip = new JSZip();

  logger.info(`${LOG_PREFIX} Starting EPUB generation (image-rendered mode)`, {
    context: 'generateEPUB',
    metadata: {
      bookId: input.bookId,
      pageCount: layout.pages.length,
      hasCover: !!layout.coverImageUrl,
    },
  });

  // 1. mimetype (MUST be first file, MUST be uncompressed)
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  // 2. META-INF/container.xml
  zip.file('META-INF/container.xml', generateContainerXML());

  // 3. Download and compress source images (used as input for Puppeteer)
  const sourceImageMap = await downloadAndCompressImages(layout);
  const coverBuffer = sourceImageMap.get('cover.jpg');

  // 4. Render all pages as JPEG screenshots via Puppeteer
  const renderedImageMap = await renderPagesAsImages(
    layout.pages,
    sourceImageMap,
    coverBuffer,
    title
  );

  // 5. Add RENDERED images to ZIP (not source images)
  const allImageFilenames: string[] = [];
  for (const [filename, buffer] of renderedImageMap.entries()) {
    zip.file(`OEBPS/images/${filename}`, buffer);
    allImageFilenames.push(filename);
  }

  // 6. Generate minimal image-wrapper XHTML pages
  const pageFiles: string[] = [];
  const hasCover = renderedImageMap.has('cover.jpg');

  if (hasCover) {
    zip.file('OEBPS/pages/cover.xhtml', generateImageCoverXHTML(title));
    pageFiles.push('cover');
  }

  for (const page of layout.pages) {
    const pageId = `page-${String(page.pageNumber).padStart(3, '0')}`;
    const imageFilename = `${pageId}.jpg`;
    zip.file(
      `OEBPS/pages/${pageId}.xhtml`,
      generateImagePageXHTML(imageFilename, page.title ?? '', page.pageNumber)
    );
    pageFiles.push(pageId);
  }

  // 7. OPF (manifest + spine) — no CSS in image-rendered mode
  zip.file(
    'OEBPS/content.opf',
    generateOPF({
      bookUUID,
      title,
      author,
      language,
      pageFiles,
      imageFilenames: allImageFilenames,
      hasCover,
      imageRenderedMode: true,
    })
  );

  // 8. TOC
  zip.file('OEBPS/toc.ncx', generateNCX(bookUUID, title, layout.pages));
  zip.file('OEBPS/toc.xhtml', generateNAV(layout.pages));

  // 9. Generate ZIP buffer
  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  logger.info(`${LOG_PREFIX} EPUB generated (image-rendered)`, {
    context: 'generateEPUB',
    metadata: {
      bookId: input.bookId,
      fileSize: buffer.length,
      pageCount: layout.pages.length,
      imageCount: renderedImageMap.size,
    },
  });

  return {
    buffer,
    pageCount: layout.pages.length + (hasCover ? 1 : 0),
    imageCount: renderedImageMap.size,
    hasCover,
  };
}
