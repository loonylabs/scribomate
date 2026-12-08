/**
 * Tests for EPUB Structure Generators
 *
 * Validates container.xml, OPF, NCX, and NAV generation.
 *
 * @since KDP EPUB Publishing Feature v1.0
 */

import { describe, test, expect } from 'vitest';
import { AI_DISCLOSURE_TEXT } from '@/lib/exports/aiDisclosure';
import {
  escapeXML,
  generateContainerXML,
  generateOPF,
  generateNCX,
  generateNAV,
} from '@/lib/services/epub/epubStructure';
import type { EpubPage } from '@/shared/types/tti.layout.types';

// ── Test Data ───────────────────────────────────────────────────────────────

const mockPages: EpubPage[] = [
  {
    id: 's1-p0',
    pageNumber: 1,
    template: 'image-top',
    text: 'Once upon a time...',
    title: 'Chapter 1: The Beginning',
    imageUrl: 'https://example.com/img1.jpg',
    sectionId: 's1',
  },
  {
    id: 's1-p1',
    pageNumber: 2,
    template: 'text-only',
    text: 'The adventure continues...',
    sectionId: 's1',
  },
  {
    id: 's2-p0',
    pageNumber: 3,
    template: 'fullscreen-overlay',
    text: 'A new chapter begins.',
    title: 'Chapter 2: The Journey',
    imageUrl: 'https://example.com/img2.jpg',
    sectionId: 's2',
  },
];

// ── escapeXML ───────────────────────────────────────────────────────────────

describe('escapeXML', () => {
  test('escapes ampersand', () => {
    expect(escapeXML('Tom & Jerry')).toBe('Tom &amp; Jerry');
  });

  test('escapes angle brackets', () => {
    expect(escapeXML('<script>alert("xss")</script>')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'
    );
  });

  test('escapes quotes', () => {
    expect(escapeXML('He said "hello"')).toBe('He said &quot;hello&quot;');
  });

  test('escapes apostrophes', () => {
    expect(escapeXML("it's")).toBe('it&apos;s');
  });

  test('handles empty string', () => {
    expect(escapeXML('')).toBe('');
  });

  test('handles string with no special characters', () => {
    expect(escapeXML('Hello World')).toBe('Hello World');
  });
});

// ── container.xml ───────────────────────────────────────────────────────────

describe('generateContainerXML', () => {
  test('generates valid container.xml', () => {
    const xml = generateContainerXML();
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('urn:oasis:names:tc:opendocument:xmlns:container');
    expect(xml).toContain('rootfile full-path="OEBPS/content.opf"');
    expect(xml).toContain('media-type="application/oebps-package+xml"');
  });
});

// ── OPF ─────────────────────────────────────────────────────────────────────

describe('generateOPF', () => {
  const defaultParams = {
    bookUUID: '12345678-1234-1234-1234-123456789abc',
    title: 'Der kleine Drache',
    author: 'Max Mustermann',
    language: 'de',
    pageFiles: ['cover', 'page-001', 'page-002', 'page-003'],
    imageFilenames: ['cover.jpg', 'page-001.jpg', 'page-003.jpg'],
    hasCover: true,
  };

  test('contains XML declaration and package element', () => {
    const opf = generateOPF(defaultParams);
    expect(opf).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(opf).toContain('<package xmlns="http://www.idpf.org/2007/opf" version="3.0"');
  });

  test('declares the book as AI-generated in the metadata', () => {
    // A non-visible mark in the EPUB metadata — no visible note inside the
    // book, which would devalue the user's result.
    const opf = generateOPF(defaultParams);
    expect(opf).toContain(`<dc:description>${AI_DISCLOSURE_TEXT}</dc:description>`);
  });

  test('keeps the disclosure inside the metadata block, not the manifest', () => {
    const opf = generateOPF(defaultParams);
    const metadataBlock = opf.slice(opf.indexOf('<metadata'), opf.indexOf('</metadata>'));
    expect(metadataBlock).toContain(AI_DISCLOSURE_TEXT);
  });

  test('uses no undeclared property prefix — that would break EPUB validation', () => {
    const opf = generateOPF(defaultParams);
    // Only prefixes the package element declares may appear. `dc:` and
    // `rendition:`/`dcterms:` are the ones EPUB 3 predefines here.
    const prefixes = [...opf.matchAll(/property="([a-z]+):/g)].map((m) => m[1]);
    for (const prefix of new Set(prefixes)) {
      expect(['rendition', 'dcterms', 'schema'], `undeclared prefix "${prefix}:"`).toContain(prefix);
    }
  });

  test('contains fixed-layout metadata', () => {
    const opf = generateOPF(defaultParams);
    expect(opf).toContain('rendition:layout');
    expect(opf).toContain('pre-paginated');
    expect(opf).toContain('rendition:orientation');
    expect(opf).toContain('portrait');
    expect(opf).toContain('rendition:spread');
    expect(opf).toContain('none');
  });

  test('contains Dublin Core metadata', () => {
    const opf = generateOPF(defaultParams);
    expect(opf).toContain('<dc:identifier id="BookId">urn:uuid:12345678');
    expect(opf).toContain('<dc:title>Der kleine Drache</dc:title>');
    expect(opf).toContain('<dc:creator>Max Mustermann</dc:creator>');
    expect(opf).toContain('<dc:language>de</dc:language>');
  });

  test('contains dcterms:modified meta', () => {
    const opf = generateOPF(defaultParams);
    expect(opf).toContain('property="dcterms:modified"');
  });

  test('includes cover-image in manifest when hasCover is true', () => {
    const opf = generateOPF(defaultParams);
    expect(opf).toContain('id="cover-image"');
    expect(opf).toContain('properties="cover-image"');
    expect(opf).toContain('<meta name="cover" content="cover-image"');
  });

  test('excludes cover-image when hasCover is false', () => {
    const opf = generateOPF({ ...defaultParams, hasCover: false });
    expect(opf).not.toContain('id="cover-image"');
    expect(opf).not.toContain('<meta name="cover"');
  });

  test('manifest includes all page files', () => {
    const opf = generateOPF(defaultParams);
    expect(opf).toContain('id="cover"');
    expect(opf).toContain('id="page-001"');
    expect(opf).toContain('id="page-002"');
    expect(opf).toContain('id="page-003"');
  });

  test('manifest includes page images (excluding cover)', () => {
    const opf = generateOPF(defaultParams);
    expect(opf).toContain('href="images/page-001.jpg"');
    expect(opf).toContain('href="images/page-003.jpg"');
    // Cover is handled separately, should not be in the regular image list
  });

  test('spine references all pages in order', () => {
    const opf = generateOPF(defaultParams);
    expect(opf).toContain('idref="cover"');
    expect(opf).toContain('idref="page-001"');
    expect(opf).toContain('idref="page-002"');
    expect(opf).toContain('idref="page-003"');
  });

  test('manifest includes NCX and NAV items', () => {
    const opf = generateOPF(defaultParams);
    expect(opf).toContain('id="ncx"');
    expect(opf).toContain('application/x-dtbncx+xml');
    expect(opf).toContain('id="nav"');
    expect(opf).toContain('properties="nav"');
  });

  test('manifest includes CSS', () => {
    const opf = generateOPF(defaultParams);
    expect(opf).toContain('id="css"');
    expect(opf).toContain('href="css/styles.css"');
    expect(opf).toContain('media-type="text/css"');
  });

  test('escapes title with special characters', () => {
    const opf = generateOPF({ ...defaultParams, title: 'Tom & Jerry\'s <Adventure>' });
    expect(opf).toContain('Tom &amp; Jerry&apos;s &lt;Adventure&gt;');
  });

  test('omits CSS from manifest when imageRenderedMode is true', () => {
    const opf = generateOPF({ ...defaultParams, imageRenderedMode: true });
    expect(opf).not.toContain('id="css"');
    expect(opf).not.toContain('href="css/styles.css"');
    expect(opf).not.toContain('media-type="text/css"');
    // Other manifest items should still be present
    expect(opf).toContain('id="ncx"');
    expect(opf).toContain('id="nav"');
    expect(opf).toContain('id="cover-image"');
  });

  test('includes CSS in manifest by default (imageRenderedMode undefined)', () => {
    const opf = generateOPF(defaultParams);
    expect(opf).toContain('id="css"');
    expect(opf).toContain('href="css/styles.css"');
  });

  test('includes CSS in manifest when imageRenderedMode is false', () => {
    const opf = generateOPF({ ...defaultParams, imageRenderedMode: false });
    expect(opf).toContain('id="css"');
    expect(opf).toContain('href="css/styles.css"');
  });
});

// ── NCX ─────────────────────────────────────────────────────────────────────

describe('generateNCX', () => {
  const bookUUID = '12345678-1234-1234-1234-123456789abc';

  test('generates valid NCX structure', () => {
    const ncx = generateNCX(bookUUID, 'My Book', mockPages);
    expect(ncx).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(ncx).toContain('http://www.daisy.org/z3986/2005/ncx/');
    expect(ncx).toContain('version="2005-1"');
  });

  test('includes book UUID', () => {
    const ncx = generateNCX(bookUUID, 'My Book', mockPages);
    expect(ncx).toContain(`content="urn:uuid:${bookUUID}"`);
  });

  test('includes docTitle', () => {
    const ncx = generateNCX(bookUUID, 'My Book', mockPages);
    expect(ncx).toContain('<text>My Book</text>');
  });

  test('generates navPoints only for pages with titles', () => {
    const ncx = generateNCX(bookUUID, 'My Book', mockPages);
    // Pages with titles: page 1 (Chapter 1) and page 3 (Chapter 2)
    expect(ncx).toContain('Chapter 1: The Beginning');
    expect(ncx).toContain('Chapter 2: The Journey');
    // Page 2 has no title → no navPoint
    expect(ncx).not.toContain('page-002');
  });

  test('navPoints link to correct page files', () => {
    const ncx = generateNCX(bookUUID, 'My Book', mockPages);
    expect(ncx).toContain('src="pages/page-001.xhtml"');
    expect(ncx).toContain('src="pages/page-003.xhtml"');
  });

  test('handles empty pages array', () => {
    const ncx = generateNCX(bookUUID, 'My Book', []);
    expect(ncx).toContain('<navMap>');
    expect(ncx).not.toContain('navPoint');
  });
});

// ── NAV ─────────────────────────────────────────────────────────────────────

describe('generateNAV', () => {
  test('generates valid XHTML NAV', () => {
    const nav = generateNAV(mockPages);
    expect(nav).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(nav).toContain('epub:type="toc"');
    expect(nav).toContain('<h1>Table of Contents</h1>');
  });

  test('includes links for pages with titles', () => {
    const nav = generateNAV(mockPages);
    expect(nav).toContain('<a href="pages/page-001.xhtml">Chapter 1: The Beginning</a>');
    expect(nav).toContain('<a href="pages/page-003.xhtml">Chapter 2: The Journey</a>');
  });

  test('excludes pages without titles', () => {
    const nav = generateNAV(mockPages);
    expect(nav).not.toContain('page-002');
  });

  test('handles empty pages array', () => {
    const nav = generateNAV([]);
    expect(nav).toContain('<ol>');
    expect(nav).not.toContain('<li>');
  });
});
