/**
 * Tests for EPUB Image Page Templates
 *
 * Validates the minimal XHTML wrappers used for image-rendered EPUB pages.
 *
 * @since KDP EPUB Publishing Feature v2.0
 */

import { describe, test, expect } from 'vitest';
import {
  generateImagePageXHTML,
  generateImageCoverXHTML,
} from '@/lib/services/epub/epubImagePageTemplates';

// ── generateImagePageXHTML ─────────────────────────────────────────────────

describe('generateImagePageXHTML', () => {
  test('produces valid XHTML with XML declaration', () => {
    const xhtml = generateImagePageXHTML('page-001.jpg', 'Chapter 1', 1);
    expect(xhtml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xhtml).toContain('xmlns="http://www.w3.org/1999/xhtml"');
    expect(xhtml).toContain('xmlns:epub="http://www.idpf.org/2007/ops"');
  });

  test('includes viewport meta for 1024x1366', () => {
    const xhtml = generateImagePageXHTML('page-001.jpg', 'Chapter 1', 1);
    expect(xhtml).toContain('width=1024, height=1366');
  });

  test('includes minimal inline CSS (no external stylesheet)', () => {
    const xhtml = generateImagePageXHTML('page-001.jpg', 'Chapter 1', 1);
    expect(xhtml).toContain('<style>');
    expect(xhtml).toContain('width: 1024px');
    expect(xhtml).toContain('height: 1366px');
    expect(xhtml).not.toContain('href="../css/styles.css"');
  });

  test('references image with correct path', () => {
    const xhtml = generateImagePageXHTML('page-005.jpg', 'Chapter 5', 5);
    expect(xhtml).toContain('src="../images/page-005.jpg"');
  });

  test('includes page title in <title> tag', () => {
    const xhtml = generateImagePageXHTML('page-001.jpg', 'Chapter 1', 1);
    expect(xhtml).toContain('<title>Chapter 1</title>');
  });

  test('uses page number as fallback title', () => {
    const xhtml = generateImagePageXHTML('page-003.jpg', '', 3);
    expect(xhtml).toContain('<title>Page 3</title>');
  });

  test('includes alt text matching title', () => {
    const xhtml = generateImagePageXHTML('page-001.jpg', 'The Beginning', 1);
    expect(xhtml).toContain('alt="The Beginning"');
  });

  test('escapes special characters in title', () => {
    const xhtml = generateImagePageXHTML('page-001.jpg', 'Tom & Jerry\'s Chapter', 1);
    expect(xhtml).toContain('Tom &amp; Jerry&apos;s Chapter');
  });

  test('escapes special characters in image filename', () => {
    const xhtml = generateImagePageXHTML('page-"special".jpg', 'Page', 1);
    expect(xhtml).toContain('src="../images/page-&quot;special&quot;.jpg"');
  });

  test('body contains only a single img element', () => {
    const xhtml = generateImagePageXHTML('page-001.jpg', 'Chapter 1', 1);
    const bodyMatch = xhtml.match(/<body>([\s\S]*?)<\/body>/);
    expect(bodyMatch).toBeTruthy();
    const bodyContent = bodyMatch![1].trim();
    expect(bodyContent).toMatch(/^<img\s/);
  });
});

// ── generateImageCoverXHTML ───────────────────────────────────────────────

describe('generateImageCoverXHTML', () => {
  test('produces valid XHTML with XML declaration', () => {
    const xhtml = generateImageCoverXHTML('My Book');
    expect(xhtml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xhtml).toContain('xmlns="http://www.w3.org/1999/xhtml"');
  });

  test('includes viewport meta for 1024x1366', () => {
    const xhtml = generateImageCoverXHTML('My Book');
    expect(xhtml).toContain('width=1024, height=1366');
  });

  test('references cover.jpg', () => {
    const xhtml = generateImageCoverXHTML('My Book');
    expect(xhtml).toContain('src="../images/cover.jpg"');
  });

  test('includes book title in <title> and alt', () => {
    const xhtml = generateImageCoverXHTML('Der kleine Drache');
    expect(xhtml).toContain('<title>Der kleine Drache</title>');
    expect(xhtml).toContain('alt="Der kleine Drache"');
  });

  test('escapes special characters', () => {
    const xhtml = generateImageCoverXHTML('Tom & Jerry\'s Book');
    expect(xhtml).toContain('Tom &amp; Jerry&apos;s Book');
  });

  test('includes minimal inline CSS', () => {
    const xhtml = generateImageCoverXHTML('My Book');
    expect(xhtml).toContain('<style>');
    expect(xhtml).toContain('width: 1024px');
    expect(xhtml).not.toContain('href="../css/styles.css"');
  });
});
