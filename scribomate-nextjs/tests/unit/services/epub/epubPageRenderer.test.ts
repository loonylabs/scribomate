/**
 * Tests for EPUB Page Renderer — Standalone HTML Generation
 *
 * Tests generateStandalonePageHTML() and generateStandaloneCoverHTML()
 * which produce self-contained HTML for Puppeteer rendering.
 * Pure string tests — no Puppeteer mocking needed.
 *
 * @since KDP EPUB Publishing Feature v2.0
 */

import { describe, test, expect } from 'vitest';
import {
  generateStandalonePageHTML,
  generateStandaloneCoverHTML,
} from '@/lib/services/epub/epubPageRenderer';
import type { EpubPage } from '@/shared/types/tti.layout.types';

// ── Test Data ───────────────────────────────────────────────────────────────

const basePage = (template: EpubPage['template']): EpubPage => ({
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

const fakeBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

// ── generateStandalonePageHTML ─────────────────────────────────────────────

describe('generateStandalonePageHTML', () => {
  test('produces valid HTML with DOCTYPE', () => {
    const html = generateStandalonePageHTML(basePage('image-top'));
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<html>');
    expect(html).toContain('</html>');
  });

  test('inlines CSS via <style> tag (no external stylesheet)', () => {
    const html = generateStandalonePageHTML(basePage('image-top'));
    expect(html).toContain('<style>');
    // Should include actual CSS content
    expect(html).toContain('.layout-image-top');
    expect(html).toContain('.layout-fullscreen');
    // Should NOT reference external CSS file
    expect(html).not.toContain('href="../css/styles.css"');
  });

  test('includes viewport meta for 1024x1366', () => {
    const html = generateStandalonePageHTML(basePage('text-only'));
    expect(html).toContain('width=1024, height=1366');
  });

  test('embeds image as base64 data URI when provided', () => {
    const html = generateStandalonePageHTML(basePage('image-top'), fakeBase64);
    expect(html).toContain(`data:image/jpeg;base64,${fakeBase64}`);
  });

  test('omits image when no base64 provided', () => {
    const html = generateStandalonePageHTML(basePage('image-top'));
    expect(html).not.toContain('data:image/jpeg;base64');
    // Image area should be empty
    expect(html).toContain('<div class="image-area"></div>');
  });

  test('renders image-top template correctly', () => {
    const html = generateStandalonePageHTML(basePage('image-top'), fakeBase64);
    expect(html).toContain('template-image-top');
    expect(html).toContain('layout-image-top');
    expect(html).toContain('<img src="data:image/jpeg;base64,');
    expect(html).toContain('Once upon a time in a magical forest.');
    expect(html).toContain('Chapter 1');
  });

  test('renders image-left template correctly', () => {
    const html = generateStandalonePageHTML(basePage('image-left'), fakeBase64);
    expect(html).toContain('template-image-left');
    expect(html).toContain('layout-image-left');
  });

  test('renders fullscreen-overlay template correctly', () => {
    const html = generateStandalonePageHTML(basePage('fullscreen-overlay'), fakeBase64);
    expect(html).toContain('template-fullscreen-overlay');
    expect(html).toContain('bg-image');
    expect(html).toContain('text-overlay');
  });

  test('renders text-only template correctly', () => {
    const page = { ...basePage('text-only'), imageUrl: undefined };
    const html = generateStandalonePageHTML(page);
    expect(html).toContain('template-text-only');
    expect(html).toContain('layout-text-only');
    expect(html).not.toContain('<img');
  });

  test('renders image-bottom template correctly', () => {
    const html = generateStandalonePageHTML(basePage('image-bottom'), fakeBase64);
    expect(html).toContain('template-image-bottom');
    expect(html).toContain('layout-image-bottom');
  });

  test('includes per-page inline styles for custom split', () => {
    const page: EpubPage = { ...basePage('image-top'), imageSplitPercent: 40 };
    const html = generateStandalonePageHTML(page, fakeBase64);
    expect(html).toContain('height: 40%');
    expect(html).toContain('height: 60%');
  });

  test('includes per-page inline styles for focal point', () => {
    const page: EpubPage = { ...basePage('image-top'), focalPoint: { x: 30, y: 70 } };
    const html = generateStandalonePageHTML(page, fakeBase64);
    expect(html).toContain('object-position: 30% 70%');
  });

  test('escapes special characters in title', () => {
    const page: EpubPage = { ...basePage('text-only'), title: 'Tom & Jerry\'s <Book>' };
    const html = generateStandalonePageHTML(page);
    expect(html).toContain('Tom &amp; Jerry&apos;s &lt;Book&gt;');
  });

  test('uses page number in title when no title provided', () => {
    const page: EpubPage = { ...basePage('text-only'), title: undefined, pageNumber: 5 };
    const html = generateStandalonePageHTML(page);
    expect(html).toContain('<title>Page 5</title>');
  });
});

// ── generateStandaloneCoverHTML ────────────────────────────────────────────

describe('generateStandaloneCoverHTML', () => {
  test('produces valid HTML with DOCTYPE', () => {
    const html = generateStandaloneCoverHTML('My Book', fakeBase64);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('</html>');
  });

  test('inlines CSS via <style> tag', () => {
    const html = generateStandaloneCoverHTML('My Book', fakeBase64);
    expect(html).toContain('<style>');
    expect(html).toContain('.cover-container');
  });

  test('embeds cover image as base64 data URI', () => {
    const html = generateStandaloneCoverHTML('My Book', fakeBase64);
    expect(html).toContain(`data:image/jpeg;base64,${fakeBase64}`);
  });

  test('includes cover page classes', () => {
    const html = generateStandaloneCoverHTML('My Book', fakeBase64);
    expect(html).toContain('cover-page');
    expect(html).toContain('cover-image');
  });

  test('includes book title', () => {
    const html = generateStandaloneCoverHTML('Der kleine Drache', fakeBase64);
    expect(html).toContain('<title>Der kleine Drache</title>');
  });

  test('escapes special characters in title', () => {
    const html = generateStandaloneCoverHTML('Tom & Jerry\'s Book', fakeBase64);
    expect(html).toContain('alt="Tom &amp; Jerry&apos;s Book"');
  });
});
