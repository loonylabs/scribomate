/**
 * EPUB Structure Generators
 *
 * Generates the structural XML/XHTML files for an EPUB 3.0 package:
 * - container.xml (META-INF)
 * - content.opf (OPF package document)
 * - toc.ncx (EPUB 2 backward compat)
 * - toc.xhtml (EPUB 3 NAV)
 *
 * @since KDP EPUB Publishing Feature v1.0
 */

import type { EpubPage } from '@/shared/types/tti.layout.types';
import { AI_DISCLOSURE_TEXT } from '@/lib/exports/aiDisclosure';

// ============================================
// HELPERS
// ============================================

/** Escape XML special characters */
export function escapeXML(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// ============================================
// container.xml
// ============================================

export function generateContainerXML(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml" />
  </rootfiles>
</container>`;
}

// ============================================
// content.opf (OPF Package Document)
// ============================================

export interface GenerateOPFParams {
  bookUUID: string;
  title: string;
  author: string;
  language: string;
  pageFiles: string[];
  imageFilenames: string[];
  hasCover: boolean;
  /** When true, omit CSS from manifest (image-rendered pages don't need external CSS) */
  imageRenderedMode?: boolean;
}

export function generateOPF(params: GenerateOPFParams): string {
  const { bookUUID, title, author, language, pageFiles, imageFilenames, hasCover, imageRenderedMode } = params;

  const manifestPages = pageFiles
    .map((f) => `    <item id="${f}" href="pages/${f}.xhtml" media-type="application/xhtml+xml" />`)
    .join('\n');

  const manifestImages = imageFilenames
    .filter((img) => img !== 'cover.jpg') // Cover handled separately
    .map((img, i) => `    <item id="img-${i}" href="images/${img}" media-type="image/jpeg" />`)
    .join('\n');

  const spineItems = pageFiles
    .map((f) => `    <itemref idref="${f}" />`)
    .join('\n');

  const coverItems = hasCover
    ? `    <item id="cover-image" href="images/cover.jpg" media-type="image/jpeg" properties="cover-image" />`
    : '';

  const coverMeta = hasCover
    ? `    <meta name="cover" content="cover-image" />`
    : '';

  const cssItem = imageRenderedMode
    ? ''
    : '    <item id="css" href="css/styles.css" media-type="text/css" />\n';

  return `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="BookId">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="BookId">urn:uuid:${bookUUID}</dc:identifier>
    <dc:title>${escapeXML(title)}</dc:title>
    <dc:creator>${escapeXML(author)}</dc:creator>
    <dc:language>${language}</dc:language>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')}</meta>
    <!-- AI disclosure. dc:description only — a custom property prefix would
         need an xmlns/prefix declaration on <package> to stay valid EPUB 3. -->
    <dc:description>${escapeXML(AI_DISCLOSURE_TEXT)}</dc:description>
    <meta property="rendition:layout">pre-paginated</meta>
    <meta property="rendition:orientation">portrait</meta>
    <meta property="rendition:spread">none</meta>
${coverMeta}
  </metadata>

  <manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml" />
    <item id="nav" href="toc.xhtml" media-type="application/xhtml+xml" properties="nav" />
${cssItem}${coverItems}
${manifestPages}
${manifestImages}
  </manifest>

  <spine toc="ncx">
${spineItems}
  </spine>
</package>`;
}

// ============================================
// toc.ncx (EPUB 2 backward compat)
// ============================================

export function generateNCX(bookUUID: string, title: string, pages: EpubPage[]): string {
  // Build navPoints only for section-starting pages (pages with a title)
  const tocEntries = pages
    .filter((p) => p.title)
    .map((p, i) => {
      const filename = `page-${String(p.pageNumber).padStart(3, '0')}`;
      return `    <navPoint id="navPoint-${i + 1}" playOrder="${i + 1}">
      <navLabel><text>${escapeXML(p.title!)}</text></navLabel>
      <content src="pages/${filename}.xhtml" />
    </navPoint>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="urn:uuid:${bookUUID}" />
    <meta name="dtb:depth" content="1" />
    <meta name="dtb:totalPageCount" content="0" />
    <meta name="dtb:maxPageNumber" content="0" />
  </head>
  <docTitle><text>${escapeXML(title)}</text></docTitle>
  <navMap>
${tocEntries}
  </navMap>
</ncx>`;
}

// ============================================
// toc.xhtml (EPUB 3 NAV)
// ============================================

export function generateNAV(pages: EpubPage[]): string {
  const tocItems = pages
    .filter((p) => p.title)
    .map((p) => {
      const filename = `page-${String(p.pageNumber).padStart(3, '0')}`;
      return `      <li><a href="pages/${filename}.xhtml">${escapeXML(p.title!)}</a></li>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <meta charset="UTF-8" />
  <title>Table of Contents</title>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Table of Contents</h1>
    <ol>
${tocItems}
    </ol>
  </nav>
</body>
</html>`;
}
