/**
 * EPUB Page Renderer — Puppeteer-based Image Rendering
 *
 * Renders EPUB pages as JPEG screenshots via Puppeteer to guarantee
 * pixel-perfect, reader-independent rendering across all EPUB readers.
 *
 * Two responsibilities:
 * A) generateStandalonePageHTML() — self-contained HTML with inlined CSS + base64 images
 * B) renderPagesAsImages() — Puppeteer screenshots at 1024×1366
 *
 * @since KDP EPUB Publishing Feature v2.0 — Image-based rendering
 */

import { logger } from '@/lib/logging';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import type { EpubPage } from '@/shared/types/tti.layout.types';
import { generateStylesCSS, generatePageInlineStyles, generatePageBodyHTML } from './epubTemplates';
import { escapeXML } from './epubStructure';

// Environment-based imports: same pattern as pdfExport.service.ts
const isProduction = process.env.NODE_ENV === 'production' && process.env.RAILWAY_ENVIRONMENT;
const puppeteer = isProduction
  ? require('puppeteer-core')
  : require('puppeteer');
const chromium = isProduction ? require('@sparticuz/chromium') : null;

const LOG_PREFIX = '[EPUB Renderer]';

// ============================================
// STANDALONE HTML GENERATION
// ============================================

/**
 * Generate a self-contained HTML document for Puppeteer rendering.
 *
 * - Inlines the shared CSS via <style> tag (no external stylesheet)
 * - Includes per-page inline style overrides
 * - Embeds the image as a base64 data URI
 * - Uses the same body structure as generatePageXHTML() via shared generatePageBodyHTML()
 */
export function generateStandalonePageHTML(page: EpubPage, imageBase64?: string): string {
  const css = generateStylesCSS();
  const inlineStyles = generatePageInlineStyles(page);

  const imageSrc = imageBase64 ? `data:image/jpeg;base64,${imageBase64}` : null;

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=1024, height=1366" />
  <style>${css}</style>${inlineStyles}
  <title>${escapeXML(page.title ?? `Page ${page.pageNumber}`)}</title>
</head>
${generatePageBodyHTML(page, imageSrc)}
</html>`;
}

/**
 * Generate a self-contained HTML document for the cover page.
 */
export function generateStandaloneCoverHTML(title: string, coverBase64: string): string {
  const css = generateStylesCSS();

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=1024, height=1366" />
  <style>${css}</style>
  <title>${escapeXML(title)}</title>
</head>
<body class="page cover-page">
  <div class="cover-container">
    <img src="data:image/jpeg;base64,${coverBase64}" alt="${escapeXML(title)}" class="cover-image" />
  </div>
</body>
</html>`;
}

// ============================================
// PUPPETEER RENDERING
// ============================================

/**
 * Render all EPUB pages as JPEG images via Puppeteer screenshots.
 *
 * - Launches a single browser instance
 * - Reuses a single page tab across all pages
 * - Returns a Map of filename → JPEG Buffer
 *
 * @param pages - Array of EPUB pages to render
 * @param imageBuffers - Map of page image filename → Buffer (source images from Sharp)
 * @param coverBuffer - Optional cover image Buffer
 * @param title - Book title (for cover page HTML)
 */
export async function renderPagesAsImages(
  pages: EpubPage[],
  imageBuffers: Map<string, Buffer>,
  coverBuffer?: Buffer,
  title?: string
): Promise<Map<string, Buffer>> {
  const renderedImages = new Map<string, Buffer>();
  const { screenshotQuality, viewportWidth, viewportHeight, deviceScaleFactor } =
    EXPORT_CONFIG.epubRendering;

  logger.info(`${LOG_PREFIX} Starting Puppeteer rendering`, {
    context: 'renderPagesAsImages',
    metadata: { pageCount: pages.length, hasCover: !!coverBuffer },
  });

  const browser = await puppeteer.launch(
    isProduction && chromium
      ? {
          args: chromium.args,
          defaultViewport: chromium.defaultViewport,
          executablePath: await chromium.executablePath(),
          headless: chromium.headless,
        }
      : {
          headless: true,
          args: ['--no-sandbox', '--disable-setuid-sandbox'],
        }
  );

  try {
    const tab = await browser.newPage();
    await tab.setViewport({
      width: viewportWidth,
      height: viewportHeight,
      deviceScaleFactor,
    });

    // Render cover page
    if (coverBuffer && title) {
      const coverBase64 = coverBuffer.toString('base64');
      const coverHTML = generateStandaloneCoverHTML(title, coverBase64);
      await tab.setContent(coverHTML, { waitUntil: 'load' });
      const screenshot = await tab.screenshot({
        type: 'jpeg',
        quality: screenshotQuality,
        fullPage: false,
      });
      renderedImages.set('cover.jpg', Buffer.from(screenshot));

      logger.info(`${LOG_PREFIX} Cover rendered`, { context: 'renderPagesAsImages' });
    }

    // Render content pages
    for (const page of pages) {
      const pageFilename = `page-${String(page.pageNumber).padStart(3, '0')}.jpg`;
      const sourceImageFilename = pageFilename; // Same naming convention
      const sourceBuffer = imageBuffers.get(sourceImageFilename);

      const imageBase64 = sourceBuffer ? sourceBuffer.toString('base64') : undefined;
      const html = generateStandalonePageHTML(page, imageBase64);

      await tab.setContent(html, { waitUntil: 'load' });
      const screenshot = await tab.screenshot({
        type: 'jpeg',
        quality: screenshotQuality,
        fullPage: false,
      });
      renderedImages.set(pageFilename, Buffer.from(screenshot));
    }

    logger.info(`${LOG_PREFIX} All pages rendered`, {
      context: 'renderPagesAsImages',
      metadata: { totalRendered: renderedImages.size },
    });
  } finally {
    await browser.close();
  }

  return renderedImages;
}
