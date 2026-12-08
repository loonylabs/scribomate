/**
 * EPUB Image Page Templates
 *
 * Minimal XHTML wrappers for image-rendered EPUB pages.
 * Each page is a simple full-page <img> tag pointing to the pre-rendered JPEG.
 * No CSS needed — the layout is baked into the screenshot.
 *
 * @since KDP EPUB Publishing Feature v2.0 — Image-based rendering
 */

import { escapeXML } from './epubStructure';

/**
 * Generate minimal XHTML for an image-rendered content page.
 * The entire page is a single full-viewport JPEG image.
 */
export function generateImagePageXHTML(
  imageFilename: string,
  pageTitle: string,
  pageNumber: number
): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=1024, height=1366" />
  <style>
    * { margin: 0; padding: 0; }
    body { width: 1024px; height: 1366px; overflow: hidden; }
    img { width: 100%; height: 100%; display: block; }
  </style>
  <title>${escapeXML(pageTitle || `Page ${pageNumber}`)}</title>
</head>
<body>
  <img src="../images/${escapeXML(imageFilename)}" alt="${escapeXML(pageTitle || `Page ${pageNumber}`)}" />
</body>
</html>`;
}

/**
 * Generate minimal XHTML for an image-rendered cover page.
 */
export function generateImageCoverXHTML(title: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=1024, height=1366" />
  <style>
    * { margin: 0; padding: 0; }
    body { width: 1024px; height: 1366px; overflow: hidden; }
    img { width: 100%; height: 100%; display: block; }
  </style>
  <title>${escapeXML(title)}</title>
</head>
<body>
  <img src="../images/cover.jpg" alt="${escapeXML(title)}" />
</body>
</html>`;
}
