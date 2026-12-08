/**
 * PDF Export Service
 *
 * Handles PDF generation from book sections using Puppeteer.
 * Supports async export via job queue with Supabase Storage upload.
 *
 * @since PDF Export Feature v1.0
 * @updated Audio/Export Refactoring v1.0 - Uses shared content utilities
 * @updated PDF Moment Images v1.0 - Added image integration with anchor positioning
 */

import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import type { Database } from '@/lib/supabase/database.types';
import type { BookSection, Genre } from '@/types/ScribomateBookData';
import { getPrioritizedSectionContent } from '@/lib/utils/content.utils';
import {
  findAllAnchorPositions,
  type AnchorMatchResult,
} from '@/lib/utils/textAnchorMatcher';
import type { IllustrationData } from '@/shared/types/tti.types';
import type { SectionMoment, MomentPlacement } from '@/shared/types/tti.moment.types';
import { isSectionIllustration } from '@/shared/types/tti.moment.helpers';
import type { MomentLayout } from '@/shared/types/tti.layout.types';
import { logger } from '@/lib/logging';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { buildJobLookupMap, resolveJobImageFileId } from '@/lib/services/exports/exportJobLookup';
import { buildInternalProxyUrl, fetchInternalProxy } from '@/lib/storage/internalProxyUrl';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';

/**
 * Image placement data for a section
 */
interface ImagePlacement {
  momentId: string;
  momentTitle: string;
  imageUrl: string;
  position: number;
  confidence: number;
}

/**
 * Section data enriched with image placements
 */
interface SectionWithImages extends BookSection {
  imagePlacements?: ImagePlacement[];
}

// Environment-based imports: Use puppeteer (with Chrome) locally, puppeteer-core on Railway
const isProduction = process.env.NODE_ENV === 'production' && process.env.RAILWAY_ENVIRONMENT;
const puppeteer = isProduction
  ? require('puppeteer-core')
  : require('puppeteer');
const chromium = isProduction ? require('@sparticuz/chromium') : null;

/**
 * Convert a paragraph index to a character position in the content.
 * Returns the end position of the paragraph (where an image should be placed after).
 *
 * @param content - The section content
 * @param afterParagraphIndex - 0-based paragraph index (-1 for before first paragraph)
 * @returns Character position
 */
function paragraphIndexToPosition(content: string, afterParagraphIndex: number): number {
  if (!content || content.trim().length === 0) {
    return 0;
  }

  // Split by double newlines for paragraphs, tracking positions
  const paragraphs: Array<{ text: string; startPos: number; endPos: number }> = [];
  let currentPos = 0;

  const rawParagraphs = content.split(/\n\n+/);
  for (const p of rawParagraphs) {
    const trimmed = p.trim();
    if (trimmed.length > 0) {
      const startPos = content.indexOf(p, currentPos);
      const endPos = startPos + p.length;
      paragraphs.push({ text: trimmed, startPos, endPos });
      currentPos = endPos;
    }
  }

  if (paragraphs.length === 0) {
    return 0;
  }

  // Before first paragraph
  if (afterParagraphIndex < 0) {
    return paragraphs[0].startPos;
  }

  // After specific paragraph
  if (afterParagraphIndex < paragraphs.length) {
    return paragraphs[afterParagraphIndex].endPos;
  }

  // After last paragraph
  return paragraphs[paragraphs.length - 1].endPos;
}

/**
 * Parse a snapPointKey (e.g. "p0s2") into paragraph and sentence indices.
 */
function parseSnapPointKey(key: string): { paragraphIndex: number; sentenceIndex: number } | null {
  const match = key.match(/^p(\d+)s(\d+)$/);
  if (!match) return null;
  return { paragraphIndex: parseInt(match[1], 10), sentenceIndex: parseInt(match[2], 10) };
}

/**
 * Convert a snapPointKey to a character position in the content.
 * Places the image after the specified sentence within the specified paragraph.
 */
function snapPointKeyToPosition(content: string, snapPointKey: string): number | null {
  const parsed = parseSnapPointKey(snapPointKey);
  if (!parsed) return null;

  // Find paragraphs — same logic as useAiSuggestedPositions.splitIntoParagraphs
  const paragraphs: Array<{ text: string; textStartPos: number; endPos: number }> = [];
  let currentPos = 0;
  const rawParagraphs = content.split(/\n\n+/);
  for (const p of rawParagraphs) {
    const trimmed = p.trim();
    if (trimmed.length > 0) {
      const rawStartPos = content.indexOf(p, currentPos);
      // textStartPos = where the trimmed text actually begins in content
      const leadingWhitespace = p.length - p.trimStart().length;
      const textStartPos = rawStartPos + leadingWhitespace;
      const endPos = rawStartPos + p.length;
      paragraphs.push({ text: trimmed, textStartPos, endPos });
      currentPos = endPos;
    }
  }

  if (parsed.paragraphIndex >= paragraphs.length) return null;
  const paragraph = paragraphs[parsed.paragraphIndex];

  // Split paragraph into sentences — same regex as SectionTextWithSnapZones.splitIntoSentences
  const sentenceRegex = /[^.!?]*[.!?]+["'\u201C\u201D\u2018\u2019)]*\s*/g;
  const sentences: Array<{ endPos: number }> = [];
  let match;
  while ((match = sentenceRegex.exec(paragraph.text)) !== null) {
    if (match[0].trim().length > 0) {
      sentences.push({ endPos: paragraph.textStartPos + match.index + match[0].length });
    }
  }

  logger.info('[PDFExportService] snapPointKeyToPosition resolved', {
    context: 'PDFExportService.snapPointKeyToPosition',
    metadata: {
      snapPointKey,
      paragraphIndex: parsed.paragraphIndex,
      sentenceIndex: parsed.sentenceIndex,
      paragraphCount: paragraphs.length,
      sentenceCount: sentences.length,
      paragraphTextPreview: paragraph.text.substring(0, 80),
      resolvedEndPos: sentences[parsed.sentenceIndex]?.endPos ?? paragraph.endPos,
    },
  });

  // If no sentences found or index out of range, fall back to paragraph end
  if (sentences.length === 0 || parsed.sentenceIndex >= sentences.length) {
    return paragraph.endPos;
  }

  return sentences[parsed.sentenceIndex].endPos;
}

/**
 * PDF Export Service Class
 * Encapsulates all PDF generation logic
 */
export class PDFExportService {
  /**
   * Main entry point: Generate PDF from book sections
   *
   * @param bookId - UUID of the book
   * @param userId - UUID of the user (for audit)
   * @returns Promise<Buffer> - PDF file bytes
   * @throws Error if book not found, too large, or rendering fails
   */
  async generateBookPDF(bookId: string, userId: string, language?: string): Promise<Buffer> {
    // Create service role client for database access
    const supabase = this.createServiceClient();

    // 1. Fetch book metadata (including illustration data with pdfSettings)
    const { data: book, error: bookError } = await supabase
      .from('cnt_books')
      .select('book_data, id, title, translations, series_id')
      .eq('id', bookId)
      .eq('user_id', userId)
      .single();

    if (bookError || !book) {
      throw new Error(`Book not found: ${bookError?.message || 'Unknown error'}`);
    }

    // Load series data if book belongs to a series (for genre, setting etc.)
    let seriesData: Record<string, unknown> | null = null;
    if (book.series_id) {
      const { data: series } = await supabase
        .from('cnt_series')
        .select('series_data')
        .eq('id', book.series_id)
        .single();
      seriesData = (series?.series_data as Record<string, unknown>) ?? null;
    }

    // Determine if this is a translated export
    const rawBookDataForLang = book.book_data as { book?: { language?: string } } | null;
    const nativeLocale = rawBookDataForLang?.book?.language || 'de';
    const isTranslated = !!language && language !== nativeLocale;

    // EGRESS OPTIMIZATION: Select only needed columns for PDF generation
    // Include translations column when exporting in a translated language
    const SECTION_PDF_COLUMNS = isTranslated
      ? `id, book_id, section_order, name, description, selected_draft, rewrite, status, word_count, translations`
      : `id, book_id, section_order, name, description, selected_draft, rewrite, status, word_count`;

    // 2. Fetch all sections in order
    const { data: sections, error: sectionsError } = await supabase
      .from('cnt_book_sections')
      .select(SECTION_PDF_COLUMNS)
      .eq('book_id', bookId)
      .order('section_order', { ascending: true });

    if (sectionsError) {
      throw new Error(`Failed to fetch sections: ${sectionsError.message}`);
    }

    if (!sections || sections.length === 0) {
      throw new Error('Book has no sections to export');
    }

    // 2b. For translated exports: overlay translated content onto sections
    if (isTranslated) {
      for (const section of sections as any[]) {
        const translations = section.translations as Record<string, any> | null;
        const localeData = translations?.[language!];
        if (localeData?.content) {
          // Override section name with translated name (if available)
          if (localeData.name) {
            section.name = localeData.name;
          }
          // Override section content: put translated content into rewrite.content
          // so getPrioritizedSectionContent picks it up (rewrite > selectedDraft)
          section.rewrite = {
            ...(section.rewrite || {}),
            content: localeData.content,
          };
        }
      }
    }

    // 3. Extract illustration data and pdfSettings from book_data
    // Enrich with series-level data (genre etc.) if available
    const rawBookData = book.book_data as {
      book?: { title?: string; genre?: Genre };
      illustration?: IllustrationData;
    } | null;
    const bookData = rawBookData && seriesData ? {
      ...rawBookData,
      book: {
        ...rawBookData.book,
        genre: (seriesData.genre as Genre) ?? rawBookData.book?.genre,
      },
    } : rawBookData;
    const illustrationData = bookData?.illustration;
    // Support both new momentLayout and legacy pdfSettings
    const momentLayout = illustrationData?.momentLayout || illustrationData?.pdfSettings;

    // For translated exports: use per-locale placements if available
    if (isTranslated && momentLayout?.momentPlacementsByLocale?.[language!]) {
      (momentLayout as any).momentPlacements = momentLayout.momentPlacementsByLocale[language!];
    }

    // 4. Enrich sections with image placements
    const sectionsWithImages: SectionWithImages[] = await this.enrichSectionsWithImages(
      sections as unknown as BookSection[],
      illustrationData,
      momentLayout,
      supabase,
      userId,
      bookId
    );

    // 5. Generate HTML template with images
    // Use localized title if available for translated exports
    const bookTranslations = (book as any).translations as Record<string, any> | null;
    const localizedTitle = (language && language !== nativeLocale && bookTranslations?.[language]?.title)
      ? bookTranslations[language].title
      : (book.title || bookData?.book?.title || 'Untitled Book');

    const html = this.generateHTMLTemplate(
      {
        title: localizedTitle,
        genre: bookData?.book?.genre,
      },
      sectionsWithImages,
      language || nativeLocale
    );

    // 6. Launch Puppeteer and render PDF
    const browser = await puppeteer.launch(
      isProduction && chromium
        ? {
            // Production (Railway): Use @sparticuz/chromium
            args: chromium.args,
            defaultViewport: chromium.defaultViewport,
            executablePath: await chromium.executablePath(),
            headless: chromium.headless,
          }
        : {
            // Local development: Use bundled Chromium from puppeteer
            headless: true,
            args: ['--no-sandbox', '--disable-setuid-sandbox'],
          }
    );

    try {
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'networkidle0' });

      // Generate PDF with A4 format and proper margins
      const pdfBuffer = await page.pdf({
        format: 'A4',
        margin: {
          top: '20mm',
          bottom: '20mm',
          left: '15mm',
          right: '15mm',
        },
        printBackground: true,
        timeout: 120000, // 2 minutes max
      });

      return Buffer.from(pdfBuffer);
    } finally {
      await browser.close();
    }
  }

  /**
   * Compress an image for PDF embedding
   *
   * Fetches image from URL, compresses to JPEG with configured quality,
   * and returns a base64 data URI for embedding in HTML.
   *
   * @param imageUrl - Signed URL to fetch the image from
   * @returns Base64 data URI (data:image/jpeg;base64,...) or null on failure
   */
  private async compressImageForPdf(imageUrl: string): Promise<string | null> {
    const { quality, maxWidth, format } = EXPORT_CONFIG.pdfImageCompression;

    try {
      // Fetch image from signed URL
      const response = await fetch(imageUrl);
      if (!response.ok) {
        logger.warn('[PDFExportService] Failed to fetch image for compression', {
          context: 'PDFExportService.compressImageForPdf',
          metadata: { status: response.status, statusText: response.statusText },
        });
        return null;
      }

      const arrayBuffer = await response.arrayBuffer();
      const inputBuffer = Buffer.from(arrayBuffer);

      // Get image metadata to check dimensions
      const metadata = await sharp(inputBuffer).metadata();
      const originalWidth = metadata.width || 0;
      const originalHeight = metadata.height || 0;
      const originalSize = inputBuffer.length;

      // Compress with Sharp: resize if needed, convert to JPEG
      let pipeline = sharp(inputBuffer);

      // Resize if wider than maxWidth (maintain aspect ratio)
      if (originalWidth > maxWidth) {
        pipeline = pipeline.resize(maxWidth, null, {
          fit: 'inside',
          withoutEnlargement: true,
        });
      }

      // Convert to JPEG with configured quality
      const compressedBuffer = await pipeline
        .jpeg({ quality, mozjpeg: true })
        .toBuffer();

      const compressedSize = compressedBuffer.length;
      const reductionPercent = Math.round((1 - compressedSize / originalSize) * 100);

      logger.debug('[PDFExportService] Image compressed for PDF', {
        context: 'PDFExportService.compressImageForPdf',
        metadata: {
          originalSize,
          compressedSize,
          reductionPercent: `${reductionPercent}%`,
          originalDimensions: `${originalWidth}x${originalHeight}`,
          resized: originalWidth > maxWidth,
        },
      });

      // Convert to base64 data URI
      const base64 = compressedBuffer.toString('base64');
      return `data:image/${format};base64,${base64}`;
    } catch (error) {
      logger.error('[PDFExportService] Error compressing image', {
        context: 'PDFExportService.compressImageForPdf',
        metadata: { error: String(error) },
      });
      return null;
    }
  }

  /**
   * Enrich sections with image placements based on pdfSettings.
   *
   * Downloads images from GDrive via sys_jobs_export lookup and embeds them as base64 data URIs.
   */
  private async enrichSectionsWithImages(
    sections: BookSection[],
    illustrationData: IllustrationData | undefined,
    momentLayout: MomentLayout | undefined,
    supabase: ReturnType<typeof createClient<Database>>,
    userId: string,
    bookId: string
  ): Promise<SectionWithImages[]> {
    if (!illustrationData?.sections || !momentLayout?.selectedMoments) {
      return sections;
    }

    // Batch-load all image export jobs for this book to avoid N+1 queries
    const jobLookup = await buildJobLookupMap(
      supabase, bookId, userId,
      ['section-image', 'section-image-variant', 'character-image', 'character-image-variant', 'thumbnail']
    );

    const enrichedSections: SectionWithImages[] = [];

    for (const section of sections) {
      const sectionId = section.id;
      const selectedMomentIds = momentLayout.selectedMoments[sectionId] || [];

      // No selected moments for this section
      if (selectedMomentIds.length === 0) {
        enrichedSections.push(section);
        continue;
      }

      // Get section illustration data
      const sectionIllustration = illustrationData.sections[sectionId];
      if (!sectionIllustration || !isSectionIllustration(sectionIllustration)) {
        enrichedSections.push(section);
        continue;
      }

      // Get selected moments with images
      const momentsWithImages = sectionIllustration.moments.filter(
        (m) => selectedMomentIds.includes(m.id) && m.image?.storagePath
      );

      if (momentsWithImages.length === 0) {
        enrichedSections.push(section);
        continue;
      }

      // Get section content for anchor matching
      const content = getPrioritizedSectionContent(section);

      // Log anchor contexts for debugging
      logger.debug('[PDFExportService] Moments anchor contexts', {
        context: 'PDFExportService.enrichSectionsWithImages',
        metadata: {
          sectionId,
          moments: momentsWithImages.map((m) => ({
            id: m.id,
            title: m.title,
            hasAnchorContext: !!m.anchorContext,
            startKeywords: m.anchorContext?.start?.keywords,
            endKeywords: m.anchorContext?.end?.keywords,
            endSentence: m.anchorContext?.end?.approximateSentence?.substring(0, 80),
          })),
          contentLength: content.length,
        },
      });

      // Find anchor positions for all moments
      const anchorResults = findAllAnchorPositions(
        content,
        momentsWithImages.map((m) => ({
          id: m.id,
          anchorContext: m.anchorContext,
        }))
      );

      // Log anchor results for debugging
      logger.debug('[PDFExportService] Anchor matching results', {
        context: 'PDFExportService.enrichSectionsWithImages',
        metadata: {
          sectionId,
          results: anchorResults.map((r) => ({
            id: r.id,
            position: r.result?.position,
            confidence: r.result?.confidence,
            strategy: r.result?.strategy,
          })),
        },
      });

      // Get placements from momentLayout (support both new and legacy field names)
      // Support both current `momentPlacements` and legacy `momentPositions` field name
      const layoutWithLegacy = momentLayout as MomentLayout & { momentPositions?: Record<string, MomentPlacement> };
      const momentPlacements = layoutWithLegacy.momentPlacements || layoutWithLegacy.momentPositions || {};

      // Generate signed URLs for images
      const imagePlacements: ImagePlacement[] = [];

      for (const moment of momentsWithImages) {
        // Check for position override first
        const placement = momentPlacements[moment.id];
        let position: number;
        let confidence: number;

        if (placement) {
          // User-confirmed position — prefer sentence-level snapPointKey over paragraph-level
          if (placement.snapPointKey) {
            const snapPos = snapPointKeyToPosition(content, placement.snapPointKey);
            position = snapPos ?? paragraphIndexToPosition(content, placement.afterParagraphIndex);
          } else {
            position = paragraphIndexToPosition(content, placement.afterParagraphIndex);
          }
          confidence = 1.0; // User-confirmed positions have full confidence

          logger.info('[PDFExportService] Placement for moment', {
            context: 'PDFExportService.enrichSectionsWithImages',
            metadata: {
              sectionId,
              momentId: moment.id,
              momentTitle: moment.title,
              afterParagraphIndex: placement.afterParagraphIndex,
              snapPointKey: placement.snapPointKey || '(none)',
              characterPosition: position,
              contentLength: content.length,
            },
          });
        } else {
          // Fall back to anchor matching
          const anchorResult = anchorResults.find((r) => r.id === moment.id);
          position = anchorResult?.result?.position ?? 0;
          confidence = anchorResult?.result?.confidence ?? 0;
        }

        // Fetch, compress, and convert image to data URI for PDF embedding
        try {
          const storagePath = moment.image!.storagePath;

          logger.debug('[PDFExportService] Processing image for PDF embedding', {
            context: 'PDFExportService.enrichSectionsWithImages',
            metadata: { sectionId, momentId: moment.id, storagePath, position, confidence },
          });

          // Download image via GDrive proxy URL and compress for PDF embedding
          const job = jobLookup.get(storagePath);
          if (!job) {
            logger.warn('[PDFExportService] No export job found for image, skipping', {
              context: 'PDFExportService.enrichSectionsWithImages',
              metadata: { sectionId, momentId: moment.id, storagePath },
            });
            continue;
          }

          // PDF generation runs server-side — fetch the image bytes
          // through the internal proxy (Railway → Railway, no external
          // egress) using the secret-header wrapper so we don't 403.
          const fileId = resolveJobImageFileId(job);
          if (!fileId) {
            logger.warn('[PDFExportService] Could not resolve fileId for image, skipping', {
              context: 'PDFExportService.enrichSectionsWithImages',
              metadata: { sectionId, momentId: moment.id, storagePath },
            });
            continue;
          }

          const proxyUrl = buildInternalProxyUrl(fileId);
          const imageResponse = await fetchInternalProxy(proxyUrl);
          if (!imageResponse.ok) {
            logger.warn('[PDFExportService] Failed to download image from proxy, skipping', {
              context: 'PDFExportService.enrichSectionsWithImages',
              metadata: { sectionId, momentId: moment.id, storagePath, status: imageResponse.status },
            });
            continue;
          }

          const imageBuffer = Buffer.from(await imageResponse.arrayBuffer());

          // Compress image for PDF embedding (max 800px width, JPEG quality 80)
          const compressed = await sharp(imageBuffer)
            .resize(800, undefined, { withoutEnlargement: true })
            .jpeg({ quality: 80 })
            .toBuffer();

          const compressedDataUri = `data:image/jpeg;base64,${compressed.toString('base64')}`;

          if (!compressedDataUri) {
            logger.warn('[PDFExportService] Failed to compress image, skipping', {
              context: 'PDFExportService.enrichSectionsWithImages',
              metadata: { sectionId, momentId: moment.id, storagePath },
            });
            continue;
          }

          imagePlacements.push({
            momentId: moment.id,
            momentTitle: moment.title,
            imageUrl: compressedDataUri, // Now contains data:image/jpeg;base64,... instead of URL
            position,
            confidence,
          });
        } catch (error) {
          logger.error('[PDFExportService] Error processing image for PDF', {
            context: 'PDFExportService.enrichSectionsWithImages',
            metadata: { sectionId, momentId: moment.id, error: String(error) },
          });
        }
      }

      // Sort by position (ascending) for correct insertion order
      imagePlacements.sort((a, b) => a.position - b.position);

      logger.debug('[PDFExportService] Section enriched with images', {
        context: 'PDFExportService.enrichSectionsWithImages',
        metadata: {
          sectionId,
          sectionName: section.name,
          imageCount: imagePlacements.length,
        },
      });

      enrichedSections.push({
        ...section,
        imagePlacements,
      });
    }

    return enrichedSections;
  }

  /**
   * Upload PDF buffer to Supabase Storage
   *
   * @param pdfBuffer - Raw PDF bytes
   * @param userId - UUID of user
   * @param bookId - UUID of book
   * @param jobId - UUID of export job (unused, kept for compatibility)
   * @returns {url: signed_url, fileSize: bytes} - Ready to store in DB
   * @throws Error if upload fails or quota exceeded
   */
  async uploadPDFToStorage(
    pdfBuffer: Buffer,
    userId: string,
    bookId: string,
    jobId: string
  ): Promise<{ url: string; fileSize: number }> {
    const supabase = this.createServiceClient();

    // Construct file path: {userId}/{bookId}/export.pdf
    // Fixed per-book path ensures old PDF is overwritten automatically
    const filePath = `${userId}/${bookId}/export.pdf`;

    // TODO: Dead code — PDF upload now uses ExportJobOrchestrator + StorageAdapter pattern.
    // Remove this method if confirmed unused.
    throw new Error('uploadPDFToStorage is dead code — PDF uploads use ExportJobOrchestrator');
  }

  /**
   * Validate PDF integrity before storage
   *
   * @param buffer - PDF bytes
   * @returns boolean - true if valid PDF
   *
   * Checks for:
   * - PDF magic bytes (%PDF)
   * - File size > 0
   * - Parseable structure
   */
  private validatePDF(buffer: Buffer): boolean {
    if (!buffer || buffer.length === 0) {
      return false;
    }

    // Check for PDF magic bytes: %PDF
    const pdfMagicBytes = Buffer.from([0x25, 0x50, 0x44, 0x46]); // %PDF
    const header = buffer.slice(0, 4);

    if (!header.equals(pdfMagicBytes)) {
      return false;
    }

    // Basic size check (at least 1KB for valid PDF)
    if (buffer.length < 1024) {
      return false;
    }

    return true;
  }

  /**
   * Generate HTML template for Puppeteer rendering
   *
   * @param book - Book metadata (title, genre, etc.)
   * @param sections - SectionWithImages[] - all sections in order (may include imagePlacements)
   * @returns string - Full HTML document with CSS for printing
   *
   * HTML Structure:
   * - <!DOCTYPE html>
   * - <head> with print CSS (@media print, @page rules)
   * - <body> with:
   *   - <h1> book title
   *   - for each section:
   *     - <h2> section name
   *     - <div> section content (with inline images)
   *     - <div class="page-break">
   *   - Page breaks after each section
   *   - Margins: top/bottom 20mm, left/right 15mm
   *   - Font: serif body (Georgia), sans-serif headings
   *   - Line height: 1.6
   */
  private generateHTMLTemplate(
    book: { title?: string; genre?: Genre },
    sections: SectionWithImages[],
    htmlLang: string = 'de'
  ): string {
    const title = book.title || 'Untitled Book';
    const genreName = book.genre?.name || '';

    // Build section HTML
    const sectionsHTML = sections
      .map((section, index) => {
        // Use shared utility for content prioritization
        const content = getPrioritizedSectionContent(section);
        const sectionTitle = section.name || `Section ${index + 1}`;

        // Format content with images
        const formattedContent = section.imagePlacements && section.imagePlacements.length > 0
          ? this.formatContentWithImages(content, section.imagePlacements)
          : this.formatContent(content);

        return `
          <section class="book-section">
            <h2 class="section-title">${this.escapeHtml(sectionTitle)}</h2>
            <div class="section-content">
              ${formattedContent}
            </div>
            ${index < sections.length - 1 ? '<div class="page-break"></div>' : ''}
          </section>
        `;
      })
      .join('\n');

    return `
<!DOCTYPE html>
<html lang="${this.escapeHtml(htmlLang)}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${this.escapeHtml(title)}</title>
  <style>
    /* Reset and Base Styles */
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      font-family: Georgia, 'Times New Roman', serif;
      font-size: 12pt;
      line-height: 1.6;
      color: #000;
      background: #fff;
    }

    /* Page Setup for Print */
    @page {
      size: A4;
      margin: 20mm 15mm;
    }

    @media print {
      .page-break {
        page-break-after: always;
        break-after: page;
      }
    }

    /* Typography */
    h1 {
      font-family: 'Helvetica Neue', Arial, sans-serif;
      font-size: 24pt;
      font-weight: bold;
      text-align: center;
      margin-bottom: 10mm;
      padding-bottom: 5mm;
      border-bottom: 2px solid #333;
    }

    h2.section-title {
      font-family: 'Helvetica Neue', Arial, sans-serif;
      font-size: 18pt;
      font-weight: bold;
      margin-top: 10mm;
      margin-bottom: 5mm;
      color: #333;
    }

    .book-info {
      text-align: center;
      font-style: italic;
      color: #666;
      margin-bottom: 15mm;
    }

    /* Section Content */
    .section-content {
      text-align: justify;
      hyphens: auto;
    }

    .section-content p {
      margin-bottom: 5mm;
      text-indent: 0;
    }

    /* Moment Images */
    .moment-image-container {
      margin: 8mm 0;
      text-align: center;
      page-break-inside: avoid;
    }

    .moment-image {
      max-width: 100%;
      max-height: 120mm;
      width: auto;
      height: auto;
      border-radius: 2mm;
      box-shadow: 0 1mm 3mm rgba(0, 0, 0, 0.1);
    }

    /* Page Breaks */
    .page-break {
      height: 0;
    }
  </style>
</head>
<body>
  <h1>${this.escapeHtml(title)}</h1>
  ${genreName ? `<div class="book-info">${this.escapeHtml(genreName)}</div>` : ''}

  ${sectionsHTML}
</body>
</html>
    `.trim();
  }

  /**
   * Format content for HTML output
   * Converts plain text paragraphs to HTML
   *
   * @param content - Raw text content
   * @returns HTML formatted content
   */
  private formatContent(content: string): string {
    if (!content || content.trim().length === 0) {
      return '<p><em>No content available</em></p>';
    }

    // Split by double newlines for paragraphs
    const paragraphs = content
      .split(/\n\n+/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    return paragraphs
      .map((p) => `<p>${this.escapeHtml(p)}</p>`)
      .join('\n');
  }

  /**
   * Format content with embedded images at anchor positions
   *
   * Images are placed AFTER the sentence that contains their anchor position.
   * If content has no paragraph breaks, we split by sentences instead.
   *
   * @param content - Raw text content
   * @param imagePlacements - Images with their positions
   * @returns HTML formatted content with images
   */
  private formatContentWithImages(
    content: string,
    imagePlacements: ImagePlacement[]
  ): string {
    if (!content || content.trim().length === 0) {
      return '<p><em>No content available</em></p>';
    }

    // Split by double newlines for paragraphs, tracking positions
    const paragraphs: Array<{ text: string; startPos: number; endPos: number }> = [];
    let currentPos = 0;

    const rawParagraphs = content.split(/\n\n+/);
    for (const p of rawParagraphs) {
      const trimmed = p.trim();
      if (trimmed.length > 0) {
        const startPos = content.indexOf(p, currentPos);
        const endPos = startPos + p.length;
        paragraphs.push({ text: trimmed, startPos, endPos });
        currentPos = endPos;
      }
    }

    // Log paragraph structure and image placements for debugging
    logger.info('[PDFExportService] formatContentWithImages layout', {
      context: 'PDFExportService.formatContentWithImages',
      metadata: {
        contentLength: content.length,
        paragraphCount: paragraphs.length,
        paragraphs: paragraphs.map((p, i) => ({
          index: i,
          startPos: p.startPos,
          endPos: p.endPos,
          textPreview: p.text.substring(0, 60),
        })),
        imagePlacements: imagePlacements.map((img) => ({
          title: img.momentTitle,
          position: img.position,
        })),
      },
    });

    // If only one paragraph and multiple images with different positions,
    // we need to split by sentences to place images correctly
    if (paragraphs.length === 1 && imagePlacements.length > 1) {
      // Adjust image positions to be relative to the paragraph text (not full content)
      const paragraphOffset = paragraphs[0].startPos;
      const adjustedPlacements = imagePlacements.map((img) => ({
        ...img,
        position: Math.max(0, img.position - paragraphOffset),
      }));

      logger.debug('[PDFExportService] Using single paragraph mode with adjusted positions', {
        context: 'PDFExportService.formatContentWithImages',
        metadata: {
          paragraphOffset,
          paragraphLength: paragraphs[0].text.length,
          originalPositions: imagePlacements.map((img) => img.position),
          adjustedPositions: adjustedPlacements.map((img) => img.position),
        },
      });

      return this.formatSingleParagraphWithImages(paragraphs[0].text, adjustedPlacements);
    }

    // Create a copy of image placements to track which ones are used
    const remainingImages = [...imagePlacements];

    // Build output HTML
    const outputParts: string[] = [];

    for (let i = 0; i < paragraphs.length; i++) {
      const paragraph = paragraphs[i];
      const nextParagraph = paragraphs[i + 1];

      // Collect images for this paragraph
      const imagesForParagraph: ImagePlacement[] = [];
      const imagesToRemove: number[] = [];

      for (let j = 0; j < remainingImages.length; j++) {
        const img = remainingImages[j];
        const isWithinParagraph = img.position > paragraph.startPos && img.position <= paragraph.endPos;
        const isBetweenParagraphs = nextParagraph
          ? img.position > paragraph.endPos && img.position <= nextParagraph.startPos
          : img.position > paragraph.endPos;

        if (isWithinParagraph || isBetweenParagraphs) {
          imagesForParagraph.push(img);
          imagesToRemove.push(j);
        }
      }

      // Remove used images (in reverse order to maintain indices)
      for (const idx of imagesToRemove.reverse()) {
        remainingImages.splice(idx, 1);
      }

      if (imagesForParagraph.length === 0) {
        // No images — output paragraph as-is
        outputParts.push(`<p>${this.escapeHtml(paragraph.text)}</p>`);
      } else {
        // Has images — check if any are at sentence-level (within the paragraph, not after it)
        const imagesWithinParagraph = imagesForParagraph.filter(
          (img) => img.position > paragraph.startPos && img.position < paragraph.endPos
        );

        if (imagesWithinParagraph.length > 0) {
          // Split paragraph by sentences and insert images at the right positions
          const adjustedPlacements = imagesForParagraph.map((img) => ({
            ...img,
            position: Math.max(0, img.position - paragraph.startPos),
          }));
          outputParts.push(this.formatSingleParagraphWithImages(paragraph.text, adjustedPlacements));
        } else {
          // Images are after the paragraph end — output paragraph then images
          outputParts.push(`<p>${this.escapeHtml(paragraph.text)}</p>`);
          imagesForParagraph.sort((a, b) => a.position - b.position);
          for (const img of imagesForParagraph) {
            outputParts.push(this.generateImageHTML(img));
          }
        }
      }
    }

    // If there are any remaining images (position after all content), add them at the end
    for (const img of remainingImages) {
      outputParts.push(this.generateImageHTML(img));
    }

    return outputParts.join('\n');
  }

  /**
   * Format a single paragraph with images inserted at sentence boundaries.
   * Used when content has no paragraph breaks but multiple images.
   */
  private formatSingleParagraphWithImages(
    text: string,
    imagePlacements: ImagePlacement[]
  ): string {
    // Split text into sentences, tracking positions
    const sentenceRegex = /[^.!?]*[.!?]+["'\u201C\u201D\u2018\u2019)]*\s*/g;
    const sentences: Array<{ text: string; startPos: number; endPos: number }> = [];

    let match;
    while ((match = sentenceRegex.exec(text)) !== null) {
      const sentenceText = match[0];
      if (sentenceText.trim().length > 0) {
        sentences.push({
          text: sentenceText,
          startPos: match.index,
          endPos: match.index + sentenceText.length,
        });
      }
    }

    // Handle remaining text without sentence-ending punctuation
    const lastSentence = sentences[sentences.length - 1];
    const lastEndPos = lastSentence ? lastSentence.endPos : 0;
    const remaining = text.slice(lastEndPos);
    if (remaining.trim().length > 0) {
      sentences.push({
        text: remaining,
        startPos: lastEndPos,
        endPos: text.length,
      });
    }

    // If no sentences found, return as single paragraph with images at end
    if (sentences.length === 0) {
      const parts = [`<p>${this.escapeHtml(text)}</p>`];
      for (const img of imagePlacements) {
        parts.push(this.generateImageHTML(img));
      }
      return parts.join('\n');
    }

    logger.debug('[PDFExportService] formatSingleParagraphWithImages sentence structure', {
      context: 'PDFExportService.formatSingleParagraphWithImages',
      metadata: {
        sentenceCount: sentences.length,
        sentences: sentences.map((s, i) => ({
          index: i,
          startPos: s.startPos,
          endPos: s.endPos,
          textPreview: s.text.substring(0, 40),
        })),
      },
    });

    // Build output: group sentences into paragraphs with images in between
    const outputParts: string[] = [];
    let currentParagraphSentences: string[] = [];
    const remainingImages = [...imagePlacements].sort((a, b) => a.position - b.position);

    for (let i = 0; i < sentences.length; i++) {
      const sentence = sentences[i];
      currentParagraphSentences.push(sentence.text.trim());

      // Check if any images should be inserted after this sentence
      const imagesAfterSentence: ImagePlacement[] = [];
      const imagesToRemove: number[] = [];

      for (let j = 0; j < remainingImages.length; j++) {
        const img = remainingImages[j];
        // Image goes after this sentence if its position is after the start and before/at the next sentence start
        // Using > startPos ensures positions at sentence boundaries go after the PREVIOUS sentence
        const nextSentenceStart = sentences[i + 1]?.startPos ?? text.length;
        if (img.position > sentence.startPos && img.position <= nextSentenceStart) {
          imagesAfterSentence.push(img);
          imagesToRemove.push(j);
        }
      }

      // Remove used images
      for (const idx of imagesToRemove.reverse()) {
        remainingImages.splice(idx, 1);
      }

      // If we have images to insert, close current paragraph and insert images
      if (imagesAfterSentence.length > 0) {
        if (currentParagraphSentences.length > 0) {
          outputParts.push(`<p>${this.escapeHtml(currentParagraphSentences.join(' '))}</p>`);
          currentParagraphSentences = [];
        }

        for (const img of imagesAfterSentence) {
          outputParts.push(this.generateImageHTML(img));
        }
      }
    }

    // Add remaining sentences as final paragraph
    if (currentParagraphSentences.length > 0) {
      outputParts.push(`<p>${this.escapeHtml(currentParagraphSentences.join(' '))}</p>`);
    }

    // Add any remaining images at the end
    for (const img of remainingImages) {
      outputParts.push(this.generateImageHTML(img));
    }

    return outputParts.join('\n');
  }

  /**
   * Generate HTML for a moment image
   */
  private generateImageHTML(img: ImagePlacement): string {
    return `
      <div class="moment-image-container">
        <img src="${img.imageUrl}" alt="${this.escapeHtml(img.momentTitle)}" class="moment-image" />
      </div>
    `.trim();
  }

  /**
   * Escape HTML special characters
   *
   * @param text - Raw text
   * @returns Escaped HTML text
   */
  private escapeHtml(text: string): string {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;',
    };
    return text.replace(/[&<>"']/g, (char) => map[char]);
  }

  /**
   * Estimate PDF file size before generation
   * Used for validating 100MB limit
   *
   * @param bookId - UUID
   * @returns Promise<number> - Estimated bytes
   *
   * Rule of thumb: ~500 bytes per word in book
   */
  async estimateBookPDFSize(bookId: string): Promise<number> {
    const supabase = this.createServiceClient();

    // Fetch all sections
    const { data: sections, error } = await supabase
      .from('cnt_book_sections')
      .select('selected_draft, rewrite')
      .eq('book_id', bookId);

    if (error || !sections) {
      throw new Error(`Failed to estimate PDF size: ${error?.message || 'Unknown error'}`);
    }

    // Count total words
    let totalWords = 0;

    sections.forEach((section) => {
      const rewrite = section.rewrite as Record<string, string> | null;
      const selectedDraft = section.selected_draft as Record<string, string> | null;
      const content = rewrite?.content || selectedDraft?.content || '';
      const words = content.split(/\s+/).filter((w: string) => w.length > 0);
      totalWords += words.length;
    });

    // Estimate: ~500 bytes per word (includes formatting, images, metadata)
    const estimatedSize = totalWords * 500;

    return estimatedSize;
  }

  /**
   * Create Supabase client with service role key
   * Used for backend operations that bypass RLS
   *
   * @returns Supabase client with service role key
   */
  private createServiceClient() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error('Missing Supabase credentials');
    }

    return createClient<Database>(supabaseUrl, supabaseServiceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
}

// Export singleton instance
export const pdfExportService = new PDFExportService();
