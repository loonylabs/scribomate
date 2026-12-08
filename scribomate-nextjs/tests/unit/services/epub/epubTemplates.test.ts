/**
 * Tests for EPUB XHTML Template Generators
 *
 * Validates page XHTML generation for all 4 template types,
 * cover page, and CSS generation.
 *
 * @since KDP EPUB Publishing Feature v1.0
 */

import { describe, test, expect } from 'vitest';
import {
  generatePageXHTML,
  generatePageBodyHTML,
  generateCoverXHTML,
  generateStylesCSS,
  getPageImageFilename,
  generatePageInlineStyles,
} from '@/lib/services/epub/epubTemplates';
import type { EpubPage } from '@/shared/types/tti.layout.types';

// ── Test Data ───────────────────────────────────────────────────────────────

const pageWithImage = (template: EpubPage['template']): EpubPage => ({
  id: 's1-p0',
  pageNumber: 1,
  template,
  text: 'Once upon a time in a magical forest.',
  title: 'Chapter 1',
  imageUrl: 'https://example.com/img.jpg',
  imageStoragePath: 'images/img.jpg',
  momentId: 'm1',
  sectionId: 's1',
});

const textOnlyPage: EpubPage = {
  id: 's1-p1',
  pageNumber: 2,
  template: 'text-only',
  text: 'The adventure continues with no images.',
  title: 'Chapter 2',
  sectionId: 's1',
};

const pageWithoutTitle: EpubPage = {
  id: 's1-p2',
  pageNumber: 3,
  template: 'text-only',
  text: 'A continuation page.',
  sectionId: 's1',
};

// ── getPageImageFilename ────────────────────────────────────────────────────

describe('getPageImageFilename', () => {
  test('returns filename for page with image', () => {
    expect(getPageImageFilename(pageWithImage('image-top'))).toBe('page-001.jpg');
  });

  test('returns null for page without image', () => {
    expect(getPageImageFilename(textOnlyPage)).toBeNull();
  });

  test('pads page number to 3 digits', () => {
    const page = { ...pageWithImage('image-top'), pageNumber: 42, imageUrl: 'http://x.com/i.jpg' };
    expect(getPageImageFilename(page)).toBe('page-042.jpg');
  });
});

// ── generatePageBodyHTML ─────────────────────────────────────────────────────

describe('generatePageBodyHTML', () => {
  test('returns body element for image-top with relative image src', () => {
    const body = generatePageBodyHTML(pageWithImage('image-top'), '../images/page-001.jpg');
    expect(body).toContain('<body class="page template-image-top">');
    expect(body).toContain('layout-image-top');
    expect(body).toContain('<img src="../images/page-001.jpg"');
    expect(body).toContain('Chapter 1');
    expect(body).toContain('Once upon a time in a magical forest.');
    expect(body).toContain('</body>');
  });

  test('returns body element for image-top with data URI', () => {
    const body = generatePageBodyHTML(pageWithImage('image-top'), 'data:image/jpeg;base64,abc123');
    expect(body).toContain('<img src="data:image/jpeg;base64,abc123"');
  });

  test('returns body element with empty image area when imageSrc is null', () => {
    const body = generatePageBodyHTML(pageWithImage('image-top'), null);
    expect(body).toContain('<div class="image-area"></div>');
    expect(body).not.toContain('<img');
  });

  test('returns body for image-bottom template', () => {
    const body = generatePageBodyHTML(pageWithImage('image-bottom'), '../images/page-001.jpg');
    expect(body).toContain('template-image-bottom');
    expect(body).toContain('layout-image-bottom');
    expect(body).toContain('<img src="../images/page-001.jpg"');
  });

  test('returns body for image-left template', () => {
    const body = generatePageBodyHTML(pageWithImage('image-left'), '../images/page-001.jpg');
    expect(body).toContain('template-image-left');
    expect(body).toContain('layout-image-left');
  });

  test('returns body for fullscreen-overlay template', () => {
    const body = generatePageBodyHTML(pageWithImage('fullscreen-overlay'), '../images/page-001.jpg');
    expect(body).toContain('template-fullscreen-overlay');
    expect(body).toContain('bg-image');
    expect(body).toContain('text-overlay');
  });

  test('returns body for text-only template (ignores imageSrc)', () => {
    const body = generatePageBodyHTML(textOnlyPage, null);
    expect(body).toContain('template-text-only');
    expect(body).toContain('layout-text-only');
    expect(body).not.toContain('<img');
  });

  test('escapes special characters', () => {
    const page: EpubPage = {
      ...textOnlyPage,
      text: 'Tom & Jerry <friends>',
      title: 'Chapter & More',
    };
    const body = generatePageBodyHTML(page, null);
    expect(body).toContain('Tom &amp; Jerry &lt;friends&gt;');
    expect(body).toContain('Chapter &amp; More');
  });

  test('omits title when not present', () => {
    const body = generatePageBodyHTML(pageWithoutTitle, null);
    expect(body).not.toContain('<h2>');
  });

  test('splits multi-paragraph text into separate <p> tags', () => {
    const page: EpubPage = {
      ...textOnlyPage,
      text: 'First paragraph here.\n\nSecond paragraph here.\n\nThird paragraph.',
    };
    const body = generatePageBodyHTML(page, null);
    expect(body).toContain('<p>First paragraph here.</p>');
    expect(body).toContain('<p>Second paragraph here.</p>');
    expect(body).toContain('<p>Third paragraph.</p>');
  });

  test('handles single paragraph text (no double-newlines)', () => {
    const page: EpubPage = { ...textOnlyPage, text: 'Just one paragraph.' };
    const body = generatePageBodyHTML(page, null);
    expect(body).toContain('<p>Just one paragraph.</p>');
    // Should only have one <p> tag
    expect(body.match(/<p>/g)?.length).toBe(1);
  });

  test('ignores extra newlines between paragraphs', () => {
    const page: EpubPage = {
      ...textOnlyPage,
      text: 'Para one.\n\n\n\nPara two.',
    };
    const body = generatePageBodyHTML(page, null);
    expect(body).toContain('<p>Para one.</p>');
    expect(body).toContain('<p>Para two.</p>');
    expect(body.match(/<p>/g)?.length).toBe(2);
  });
});

// ── generatePageXHTML ───────────────────────────────────────────────────────

describe('generatePageXHTML', () => {
  test('includes XML declaration and viewport', () => {
    const xhtml = generatePageXHTML(textOnlyPage);
    expect(xhtml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xhtml).toContain('width=1024, height=1366');
  });

  test('includes CSS link', () => {
    const xhtml = generatePageXHTML(textOnlyPage);
    expect(xhtml).toContain('href="../css/styles.css"');
  });

  test('includes EPUB namespace', () => {
    const xhtml = generatePageXHTML(textOnlyPage);
    expect(xhtml).toContain('xmlns:epub="http://www.idpf.org/2007/ops"');
  });

  // Template: image-top
  test('image-top template includes image and text', () => {
    const xhtml = generatePageXHTML(pageWithImage('image-top'));
    expect(xhtml).toContain('layout-image-top');
    expect(xhtml).toContain('<img src="../images/page-001.jpg"');
    expect(xhtml).toContain('Once upon a time in a magical forest.');
    expect(xhtml).toContain('Chapter 1');
  });

  // Template: image-left
  test('image-left template includes image and text', () => {
    const xhtml = generatePageXHTML(pageWithImage('image-left'));
    expect(xhtml).toContain('layout-image-left');
    expect(xhtml).toContain('<img src="../images/page-001.jpg"');
    expect(xhtml).toContain('Once upon a time in a magical forest.');
  });

  // Template: fullscreen-overlay
  test('fullscreen-overlay template has bg-image and text-overlay', () => {
    const xhtml = generatePageXHTML(pageWithImage('fullscreen-overlay'));
    expect(xhtml).toContain('layout-fullscreen');
    expect(xhtml).toContain('bg-image');
    expect(xhtml).toContain('text-overlay');
    expect(xhtml).toContain('<img src="../images/page-001.jpg"');
  });

  // Template: text-only
  test('text-only template has no image tag', () => {
    const xhtml = generatePageXHTML(textOnlyPage);
    expect(xhtml).toContain('layout-text-only');
    expect(xhtml).not.toContain('<img');
    expect(xhtml).toContain('The adventure continues with no images.');
  });

  test('page without title omits h2 tag', () => {
    const xhtml = generatePageXHTML(pageWithoutTitle);
    expect(xhtml).not.toContain('<h2>');
  });

  test('page with title includes h2 tag', () => {
    const xhtml = generatePageXHTML(textOnlyPage);
    expect(xhtml).toContain('<h2>Chapter 2</h2>');
  });

  test('escapes special characters in text', () => {
    const page: EpubPage = {
      ...textOnlyPage,
      text: 'Tom & Jerry <friends> say "hello"',
      title: 'Chapter & More',
    };
    const xhtml = generatePageXHTML(page);
    expect(xhtml).toContain('Tom &amp; Jerry &lt;friends&gt; say &quot;hello&quot;');
    expect(xhtml).toContain('Chapter &amp; More');
  });

  test('template class is set on body', () => {
    expect(generatePageXHTML(pageWithImage('image-top'))).toContain('template-image-top');
    expect(generatePageXHTML(pageWithImage('image-left'))).toContain('template-image-left');
    expect(generatePageXHTML(pageWithImage('fullscreen-overlay'))).toContain('template-fullscreen-overlay');
    expect(generatePageXHTML(textOnlyPage)).toContain('template-text-only');
  });
});

// ── generateCoverXHTML ──────────────────────────────────────────────────────

describe('generateCoverXHTML', () => {
  test('generates valid cover XHTML', () => {
    const xhtml = generateCoverXHTML('My Book', 'Author Name');
    expect(xhtml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xhtml).toContain('width=1024, height=1366');
    expect(xhtml).toContain('cover-page');
    expect(xhtml).toContain('cover-image');
    expect(xhtml).toContain('src="../images/cover.jpg"');
  });

  test('includes book title in title tag', () => {
    const xhtml = generateCoverXHTML('Der kleine Drache', 'Max');
    expect(xhtml).toContain('<title>Der kleine Drache</title>');
  });

  test('escapes title in alt attribute', () => {
    const xhtml = generateCoverXHTML('Tom & Jerry\'s Book', 'Author');
    expect(xhtml).toContain('alt="Tom &amp; Jerry&apos;s Book"');
  });
});

// ── generateStylesCSS ──────────────────────────────────────────────────────

describe('generateStylesCSS', () => {
  test('returns non-empty CSS string', () => {
    const css = generateStylesCSS();
    expect(css.length).toBeGreaterThan(100);
  });

  test('includes all template layout classes', () => {
    const css = generateStylesCSS();
    expect(css).toContain('.layout-image-top');
    expect(css).toContain('.layout-image-left');
    expect(css).toContain('.layout-fullscreen');
    expect(css).toContain('.layout-text-only');
  });

  test('includes cover page styles', () => {
    const css = generateStylesCSS();
    expect(css).toContain('.cover-container');
    expect(css).toContain('.cover-image');
  });

  test('includes fixed-layout body dimensions', () => {
    const css = generateStylesCSS();
    expect(css).toContain('width: 1024px');
    expect(css).toContain('height: 1366px');
  });

  test('includes typography styles', () => {
    const css = generateStylesCSS();
    expect(css).toContain('font-size: 36px'); // h2
    expect(css).toContain('font-size: 24px'); // p
  });
});

// ── generatePageInlineStyles ──────────────────────────────────────────────

describe('generatePageInlineStyles', () => {
  test('returns empty string for default values (no overrides)', () => {
    const page = pageWithImage('image-top');
    expect(generatePageInlineStyles(page)).toBe('');
  });

  test('returns empty string for text-only template', () => {
    const page: EpubPage = { ...textOnlyPage, imageSplitPercent: 50 };
    expect(generatePageInlineStyles(page)).toBe('');
  });

  test('generates height overrides for image-top with custom split', () => {
    const page: EpubPage = { ...pageWithImage('image-top'), imageSplitPercent: 40 };
    const styles = generatePageInlineStyles(page);
    expect(styles).toContain('.layout-image-top .image-area { height: 40%; }');
    expect(styles).toContain('.layout-image-top .text-area { height: 60%; }');
  });

  test('generates height overrides for image-bottom with custom split', () => {
    const page: EpubPage = { ...pageWithImage('image-bottom'), imageSplitPercent: 50 };
    const styles = generatePageInlineStyles(page);
    expect(styles).toContain('.layout-image-bottom .image-area { height: 50%; }');
    expect(styles).toContain('.layout-image-bottom .text-area { height: 50%; }');
  });

  test('generates width overrides for image-left with custom split', () => {
    const page: EpubPage = { ...pageWithImage('image-left'), imageSplitPercent: 35 };
    const styles = generatePageInlineStyles(page);
    expect(styles).toContain('.layout-image-left .image-area { width: 35%; }');
    expect(styles).toContain('.layout-image-left .text-area { width: 65%; }');
  });

  test('does not inject split styles when split matches default', () => {
    const page: EpubPage = { ...pageWithImage('image-top'), imageSplitPercent: 60 };
    expect(generatePageInlineStyles(page)).toBe('');
  });

  test('generates object-position for image-top focal point', () => {
    const page: EpubPage = { ...pageWithImage('image-top'), focalPoint: { x: 30, y: 70 } };
    const styles = generatePageInlineStyles(page);
    expect(styles).toContain('.image-area img { object-position: 30% 70%; }');
  });

  test('generates object-position for fullscreen-overlay focal point', () => {
    const page: EpubPage = { ...pageWithImage('fullscreen-overlay'), focalPoint: { x: 20, y: 80 } };
    const styles = generatePageInlineStyles(page);
    expect(styles).toContain('.bg-image { object-position: 20% 80%; }');
  });

  test('does not inject focal point when at center (50/50)', () => {
    const page: EpubPage = { ...pageWithImage('image-top'), focalPoint: { x: 50, y: 50 } };
    expect(generatePageInlineStyles(page)).toBe('');
  });

  test('combines split and focal point overrides', () => {
    const page: EpubPage = {
      ...pageWithImage('image-top'),
      imageSplitPercent: 70,
      focalPoint: { x: 25, y: 75 },
    };
    const styles = generatePageInlineStyles(page);
    expect(styles).toContain('height: 70%');
    expect(styles).toContain('height: 30%');
    expect(styles).toContain('object-position: 25% 75%');
  });

  test('inline styles are injected in generatePageXHTML header', () => {
    const page: EpubPage = { ...pageWithImage('image-top'), imageSplitPercent: 40 };
    const xhtml = generatePageXHTML(page);
    expect(xhtml).toContain('<style>');
    expect(xhtml).toContain('height: 40%');
  });

  test('no inline style tag for default page', () => {
    const xhtml = generatePageXHTML(pageWithImage('image-top'));
    expect(xhtml).not.toContain('<style>');
  });
});
