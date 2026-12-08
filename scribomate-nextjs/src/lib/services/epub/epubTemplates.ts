/**
 * EPUB XHTML Template Generators
 *
 * Generates Fixed-Layout XHTML pages for each template type:
 * - image-top: Image above, text below
 * - image-left: Image left, text right
 * - fullscreen-overlay: Full-page image with text overlay
 * - text-only: Text only, no image
 *
 * Viewport: 1024×1366 (Kindle Fire 10" — most common fixed-layout target)
 *
 * @since KDP EPUB Publishing Feature v1.0
 */

import type { EpubPage } from '@/shared/types/tti.layout.types';
import { escapeXML } from './epubStructure';

// ============================================
// PER-PAGE INLINE STYLES (custom split + focal point)
// ============================================

/**
 * Default image split percentages per template.
 * Used to detect whether inline style overrides are needed.
 */
const DEFAULT_SPLITS: Record<string, number> = {
  'image-top': 60,
  'image-bottom': 60,
  'image-left': 45,
};

/**
 * Generate inline <style> block for per-page customizations.
 * Returns empty string when all values are defaults (no overrides needed).
 */
export function generatePageInlineStyles(page: EpubPage): string {
  const rules: string[] = [];
  const template = page.template;

  const defaultSplit = DEFAULT_SPLITS[template];
  const customSplit = page.imageSplitPercent;
  const hasSplitOverride = customSplit !== undefined && defaultSplit !== undefined && customSplit !== defaultSplit;

  // Split ratio overrides
  if (hasSplitOverride) {
    const imgPct = customSplit;
    const txtPct = 100 - customSplit;

    if (template === 'image-left') {
      // Horizontal split: width-based
      rules.push(`.layout-image-left .image-area { width: ${imgPct}%; }`);
      rules.push(`.layout-image-left .text-area { width: ${txtPct}%; }`);
    } else if (template === 'image-top') {
      rules.push(`.layout-image-top .image-area { height: ${imgPct}%; }`);
      rules.push(`.layout-image-top .text-area { height: ${txtPct}%; }`);
    } else if (template === 'image-bottom') {
      rules.push(`.layout-image-bottom .image-area { height: ${imgPct}%; }`);
      rules.push(`.layout-image-bottom .text-area { height: ${txtPct}%; }`);
    }
  }

  // Focal point overrides (object-position on images)
  const fp = page.focalPoint;
  const hasCustomFocal = fp && (fp.x !== 50 || fp.y !== 50);

  if (hasCustomFocal) {
    if (template === 'fullscreen-overlay') {
      rules.push(`.bg-image { object-position: ${fp.x}% ${fp.y}%; }`);
    } else if (template === 'image-top' || template === 'image-bottom' || template === 'image-left') {
      rules.push(`.image-area img { object-position: ${fp.x}% ${fp.y}%; }`);
    }
  }

  if (rules.length === 0) return '';

  return `\n  <style>\n    ${rules.join('\n    ')}\n  </style>`;
}

// ============================================
// PAGE XHTML GENERATION
// ============================================

/**
 * Get the image filename for a page (if it has an image).
 */
export function getPageImageFilename(page: EpubPage): string | null {
  if (!page.imageUrl) return null;
  return `page-${String(page.pageNumber).padStart(3, '0')}.jpg`;
}

/**
 * Generate the body inner HTML for a page based on its template.
 * Shared by both CSS-mode (generatePageXHTML) and image-rendering mode (standalone HTML).
 *
 * @param page - The EPUB page data
 * @param imageSrc - Image src attribute value (relative path or data URI), or null if no image
 */
export function generatePageBodyHTML(page: EpubPage, imageSrc: string | null): string {
  const titleHTML = page.title ? `<h2>${escapeXML(page.title)}</h2>` : '';
  // Split text by double-newlines into separate <p> tags to preserve paragraph breaks.
  // The preview uses CSS whitespace-pre-wrap, but EPUB/HTML needs actual <p> elements.
  const textHTML = page.text
    ? page.text
        .split(/\n\n+/)
        .filter((p) => p.trim())
        .map((p) => `<p>${escapeXML(p.trim())}</p>`)
        .join('\n      ')
    : '';

  switch (page.template) {
    case 'image-top':
      return `<body class="page template-image-top">
  <div class="layout-image-top">
    <div class="image-area">${imageSrc ? `<img src="${imageSrc}" alt="" />` : ''}</div>
    <div class="text-area">
      ${titleHTML}
      ${textHTML}
    </div>
  </div>
</body>`;

    case 'image-bottom':
      return `<body class="page template-image-bottom">
  <div class="layout-image-bottom">
    <div class="text-area">
      ${titleHTML}
      ${textHTML}
    </div>
    <div class="image-area">${imageSrc ? `<img src="${imageSrc}" alt="" />` : ''}</div>
  </div>
</body>`;

    case 'image-left':
      return `<body class="page template-image-left">
  <div class="layout-image-left">
    <div class="image-area">${imageSrc ? `<img src="${imageSrc}" alt="" />` : ''}</div>
    <div class="text-area">
      ${titleHTML}
      ${textHTML}
    </div>
  </div>
</body>`;

    case 'fullscreen-overlay':
      return `<body class="page template-fullscreen-overlay">
  <div class="layout-fullscreen">
    ${imageSrc ? `<img src="${imageSrc}" alt="" class="bg-image" />` : ''}
    <div class="text-overlay">
      ${titleHTML}
      ${textHTML}
    </div>
  </div>
</body>`;

    case 'text-only':
    default:
      return `<body class="page template-text-only">
  <div class="layout-text-only">
    ${titleHTML}
    ${textHTML}
  </div>
</body>`;
  }
}

/**
 * Generate XHTML for a single content page based on its template.
 */
export function generatePageXHTML(page: EpubPage): string {
  const imageFilename = getPageImageFilename(page);
  const imageSrc = imageFilename ? `../images/${imageFilename}` : null;

  const inlineStyles = generatePageInlineStyles(page);

  const header = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=1024, height=1366" />
  <link rel="stylesheet" type="text/css" href="../css/styles.css" />${inlineStyles}
  <title>${escapeXML(page.title ?? `Page ${page.pageNumber}`)}</title>
</head>`;

  return `${header}
${generatePageBodyHTML(page, imageSrc)}
</html>`;
}

// ============================================
// COVER XHTML
// ============================================

/**
 * Generate the XHTML cover page.
 */
export function generateCoverXHTML(title: string, author: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=1024, height=1366" />
  <link rel="stylesheet" type="text/css" href="../css/styles.css" />
  <title>${escapeXML(title)}</title>
</head>
<body class="page cover-page">
  <div class="cover-container">
    <img src="../images/cover.jpg" alt="${escapeXML(title)}" class="cover-image" />
  </div>
</body>
</html>`;
}

// ============================================
// SHARED CSS
// ============================================

/**
 * Generate the shared CSS stylesheet for all EPUB pages.
 * Uses Fixed-Layout dimensions: 1024×1366 (Kindle Fire 10")
 *
 * IMPORTANT: Uses absolute positioning + percentage-based dimensions
 * instead of flexbox for maximum EPUB reader compatibility.
 * Many readers (Calibre, Thorium, older Kobo) do not support CSS flexbox.
 */
export function generateStylesCSS(): string {
  return `/* Scribomate EPUB Fixed-Layout Styles */
/* Viewport: 1024 x 1366 (Kindle Fire 10") */
/* Layout: absolute positioning (no flexbox — max reader compat) */

* { margin: 0; padding: 0; box-sizing: border-box; }
body.page { width: 1024px; height: 1366px; overflow: hidden; font-family: Georgia, "Times New Roman", serif; color: #1a1a1a; }

/* Cover Page */
.cover-container { position: relative; width: 100%; height: 100%; }
.cover-image { width: 100%; height: 100%; object-fit: cover; }

/* Image Top Template — Image 60% top, Text 40% bottom */
.layout-image-top { position: relative; width: 100%; height: 100%; }
.layout-image-top .image-area { position: absolute; top: 0; left: 0; width: 100%; height: 60%; overflow: hidden; }
.layout-image-top .image-area img { width: 100%; height: 100%; object-fit: cover; }
.layout-image-top .text-area { position: absolute; bottom: 0; left: 0; width: 100%; height: 40%; padding: 48px 64px; overflow: hidden; text-align: justify; }

/* Image Bottom Template — Text 40% top, Image 60% bottom */
.layout-image-bottom { position: relative; width: 100%; height: 100%; }
.layout-image-bottom .text-area { position: absolute; top: 0; left: 0; width: 100%; height: 40%; padding: 48px 64px; overflow: hidden; text-align: justify; }
.layout-image-bottom .image-area { position: absolute; bottom: 0; left: 0; width: 100%; height: 60%; overflow: hidden; }
.layout-image-bottom .image-area img { width: 100%; height: 100%; object-fit: cover; }

/* Image Left Template — Image 45% left, Text 55% right */
.layout-image-left { position: relative; width: 100%; height: 100%; }
.layout-image-left .image-area { position: absolute; top: 0; left: 0; width: 45%; height: 100%; overflow: hidden; }
.layout-image-left .image-area img { width: 100%; height: 100%; object-fit: cover; }
.layout-image-left .text-area { position: absolute; top: 0; right: 0; width: 55%; height: 100%; padding: 64px 48px; overflow: hidden; text-align: justify; }

/* Fullscreen Overlay Template — Full-page image with text overlay */
.layout-fullscreen { position: relative; width: 100%; height: 100%; }
.layout-fullscreen .bg-image { width: 100%; height: 100%; object-fit: cover; }
.layout-fullscreen .text-overlay {
  position: absolute; bottom: 0; left: 0; right: 0;
  padding: 48px 64px;
  background: linear-gradient(transparent, rgba(0,0,0,0.7));
  color: white;
}

/* Text Only Template */
.layout-text-only {
  position: relative; width: 100%; height: 100%;
  padding: 96px 80px;
  overflow: hidden; text-align: justify;
}
.layout-text-only h2 { text-align: center; }

/* Typography */
h2 { font-size: 36px; font-weight: bold; margin-bottom: 24px; line-height: 1.3; }
p { font-size: 24px; line-height: 1.6; margin-bottom: 16px; }
p:last-child { margin-bottom: 0; }
.text-overlay h2 { color: white; }
.text-overlay p { color: rgba(255,255,255,0.95); }
`;
}
