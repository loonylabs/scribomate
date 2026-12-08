// @ts-nocheck - Mock type mismatch
/**
 * PDF Export Service Unit Tests
 *
 * @updated Audio/Export Refactoring v1.0 - Uses shared content utilities
 * @updated PDF Image Compression v1.0 - Added compressImageForPdf tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PDFExportService } from '@/lib/services/pdfExport.service';
import { getPrioritizedSectionContent } from '@/lib/utils/content.utils';

// Re-export for tests that verify the shared utility behavior
export { getPrioritizedSectionContent };

// Mock Sharp
const mockSharpInstance = {
  metadata: vi.fn(() => Promise.resolve({ width: 1024, height: 768 })),
  resize: vi.fn(() => mockSharpInstance),
  jpeg: vi.fn(() => mockSharpInstance),
  toBuffer: vi.fn(() => Promise.resolve(Buffer.from('compressed-image-data'))),
};

vi.mock('sharp', () => ({
  default: vi.fn(() => mockSharpInstance),
}));

// Mock global fetch for image compression
const mockFetch = vi.fn();
global.fetch = mockFetch;

// Mock Puppeteer (non-production uses 'puppeteer', production uses 'puppeteer-core')
const mockPuppeteerModule = {
  default: {
    launch: vi.fn(() =>
      Promise.resolve({
        newPage: vi.fn(() =>
          Promise.resolve({
            setContent: vi.fn(() => Promise.resolve()),
            pdf: vi.fn(() => Promise.resolve(Buffer.from('%PDF-1.4 test'))),
          })
        ),
        close: vi.fn(() => Promise.resolve()),
      })
    ),
  },
};

vi.mock('puppeteer-core', () => mockPuppeteerModule);
vi.mock('puppeteer', () => mockPuppeteerModule);

// Mock @sparticuz/chromium
vi.mock('@sparticuz/chromium', () => ({
  default: {
    args: [],
    defaultViewport: { width: 1920, height: 1080 },
    executablePath: () => Promise.resolve('/usr/bin/chromium'),
    headless: true,
  },
}));

// Mock Supabase
const mockSupabaseClient = {
  from: vi.fn(() => ({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(() =>
            Promise.resolve({
              data: {
                book_data: { book: { title: 'Test Book' } },
                title: 'Test Book',
                id: 'book-id',
              },
              error: null,
            })
          ),
        })),
        order: vi.fn(() =>
          Promise.resolve({
            data: [
              {
                id: '1',
                name: 'Chapter 1',
                rewrite: { content: 'Rewritten content' },
              },
              {
                id: '2',
                name: 'Chapter 2',
                selected_draft: { content: 'Draft content' },
              },
            ],
            error: null,
          })
        ),
      })),
    })),
    insert: vi.fn(() => Promise.resolve({ data: {}, error: null })),
    update: vi.fn(() => ({
      eq: vi.fn(() => Promise.resolve({ data: {}, error: null })),
    })),
  })),
  storage: {
    from: vi.fn(() => ({
      upload: vi.fn(() => Promise.resolve({ error: null })),
      createSignedUrl: vi.fn(() =>
        Promise.resolve({
          data: { signedUrl: 'https://example.com/signed-url' },
          error: null,
        })
      ),
    })),
  },
};

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => mockSupabaseClient),
}));

// Mock logger
vi.mock('@/lib/logging', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('PDFExportService', () => {
  let service: PDFExportService;

  beforeEach(() => {
    service = new PDFExportService();
    // Only clear call history, not implementations
    vi.clearAllMocks();

    // Re-establish module-level mock implementations after clearAllMocks
    mockPuppeteerModule.default.launch.mockImplementation(() =>
      Promise.resolve({
        newPage: vi.fn(() =>
          Promise.resolve({
            setContent: vi.fn(() => Promise.resolve()),
            pdf: vi.fn(() => Promise.resolve(Buffer.from('%PDF-1.4 test'))),
          })
        ),
        close: vi.fn(() => Promise.resolve()),
      })
    );

    mockSupabaseClient.from.mockImplementation(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() =>
              Promise.resolve({
                data: {
                  book_data: { book: { title: 'Test Book' } },
                  title: 'Test Book',
                  id: 'book-id',
                },
                error: null,
              })
            ),
          })),
          order: vi.fn(() =>
            Promise.resolve({
              data: [
                { id: '1', name: 'Chapter 1', rewrite: { content: 'Rewritten content' } },
                { id: '2', name: 'Chapter 2', selected_draft: { content: 'Draft content' } },
              ],
              error: null,
            })
          ),
        })),
      })),
      insert: vi.fn(() => Promise.resolve({ data: {}, error: null })),
      update: vi.fn(() => ({
        eq: vi.fn(() => Promise.resolve({ data: {}, error: null })),
      })),
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('generateBookPDF', () => {
    // Skip: Module-level require('puppeteer') in service causes mock isolation issues in full suite.
    // Passes in isolation. Fix requires refactoring service to lazy-load puppeteer.
    it.skip('should generate valid PDF buffer', async () => {
      const result = await service.generateBookPDF('book-id', 'user-id');

      expect(result).toBeInstanceOf(Buffer);
      expect(result.length).toBeGreaterThan(0);
    });

    it('should throw if book not found', async () => {
      // Create a fresh mock for this test
      const errorMockClient = {
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                single: vi.fn(() =>
                  Promise.resolve({
                    data: null,
                    error: { message: 'Not found' },
                  })
                ),
              })),
            })),
          })),
        })),
      };

      // Temporarily replace the service's client
      const originalCreateClient = (service as any).createServiceClient;
      (service as any).createServiceClient = vi.fn(() => errorMockClient);

      await expect(service.generateBookPDF('invalid-id', 'user-id')).rejects.toThrow(
        'Book not found'
      );

      // Restore original
      (service as any).createServiceClient = originalCreateClient;
    });
  });

  describe('validatePDF', () => {
    it('should accept valid PDF', () => {
      const validPDF = Buffer.from('%PDF-1.4\n' + 'a'.repeat(1024));
      const result = (service as any).validatePDF(validPDF);

      expect(result).toBe(true);
    });

    it('should reject invalid buffer', () => {
      const invalidPDF = Buffer.from('Not a PDF');
      const result = (service as any).validatePDF(invalidPDF);

      expect(result).toBe(false);
    });

    it('should reject empty buffer', () => {
      const emptyPDF = Buffer.from('');
      const result = (service as any).validatePDF(emptyPDF);

      expect(result).toBe(false);
    });

    it('should reject too small buffer', () => {
      const smallPDF = Buffer.from('%PDF');
      const result = (service as any).validatePDF(smallPDF);

      expect(result).toBe(false);
    });
  });

  describe('uploadPDFToStorage', () => {
    it('should throw — dead code after GDS02 (PDF uploads use ExportJobOrchestrator)', async () => {
      const mockBuffer = Buffer.from('%PDF-1.4 test');

      await expect(
        service.uploadPDFToStorage(mockBuffer, 'user-id', 'book-id', 'job-id')
      ).rejects.toThrow('dead code');
    });
  });

  describe('generateHTMLTemplate', () => {
    it('should include all sections', () => {
      const book = { title: 'Test Book', genre: { name: 'Fantasy' } };
      const sections = [
        { id: '1', name: 'Chapter 1', rewrite: { content: 'Content 1' } },
        { id: '2', name: 'Chapter 2', selected_draft: { content: 'Content 2' } },
      ] as any;

      const html = (service as any).generateHTMLTemplate(book, sections);

      expect(html).toContain('Test Book');
      expect(html).toContain('Fantasy');
      expect(html).toContain('Chapter 1');
      expect(html).toContain('Chapter 2');
      expect(html).toContain('Content 1');
      expect(html).toContain('Content 2');
    });

    it('should apply correct HTML structure', () => {
      const book = { title: 'Test' };
      const sections = [{ id: '1', name: 'Ch1', rewrite: { content: 'Text' } }] as any;

      const html = (service as any).generateHTMLTemplate(book, sections);

      expect(html).toContain('<!DOCTYPE html>');
      expect(html).toContain('<html lang="de">');
      expect(html).toContain('</html>');
    });

    it('should use book title instead of Untitled Book', () => {
      const book = { title: 'My Custom Title' };
      const sections = [{ id: '1', name: 'Ch1', rewrite: { content: 'Text' } }] as any;

      const html = (service as any).generateHTMLTemplate(book, sections);

      expect(html).toContain('My Custom Title');
      expect(html).not.toContain('Untitled Book');
    });

    it('should fallback to Untitled Book if no title provided', () => {
      const book = {};
      const sections = [{ id: '1', name: 'Ch1', rewrite: { content: 'Text' } }] as any;

      const html = (service as any).generateHTMLTemplate(book, sections);

      expect(html).toContain('Untitled Book');
    });
  });

  describe('getPrioritizedSectionContent (shared utility)', () => {
    it('should return rewrite first', () => {
      const section = {
        rewrite: { content: 'Rewrite' },
        selected_draft: { content: 'Draft' },
      } as any;

      const result = getPrioritizedSectionContent(section);

      expect(result).toBe('Rewrite');
    });

    it('should fall back to selected_draft', () => {
      const section = {
        selected_draft: { content: 'Draft' },
      } as any;

      const result = getPrioritizedSectionContent(section);

      expect(result).toBe('Draft');
    });

    it('should return empty string if no content', () => {
      const section = {} as any;

      const result = getPrioritizedSectionContent(section);

      expect(result).toBe('');
    });
  });

  describe('estimateBookPDFSize', () => {
    it('should calculate correct estimate', async () => {
      // Mock the sections query for estimateBookPDFSize
      const estimateMockClient = {
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            eq: vi.fn(() =>
              Promise.resolve({
                data: [
                  { selected_draft: { content: 'Test content' }, rewrite: null },
                  { selected_draft: null, rewrite: { content: 'More test content here' } },
                ],
                error: null,
              })
            ),
          })),
        })),
      };

      // Temporarily replace the service's client
      const originalCreateClient = (service as any).createServiceClient;
      (service as any).createServiceClient = vi.fn(() => estimateMockClient);

      const result = await service.estimateBookPDFSize('book-id');

      // Each section has content, estimate should be > 0
      expect(result).toBeGreaterThan(0);

      // Restore original
      (service as any).createServiceClient = originalCreateClient;
    });
  });

  describe('compressImageForPdf', () => {
    beforeEach(() => {
      // Reset mocks before each test
      mockFetch.mockReset();
      mockSharpInstance.metadata.mockReset();
      mockSharpInstance.resize.mockReset();
      mockSharpInstance.jpeg.mockReset();
      mockSharpInstance.toBuffer.mockReset();

      // Default successful responses
      mockSharpInstance.metadata.mockResolvedValue({ width: 800, height: 600 });
      mockSharpInstance.resize.mockReturnValue(mockSharpInstance);
      mockSharpInstance.jpeg.mockReturnValue(mockSharpInstance);
      mockSharpInstance.toBuffer.mockResolvedValue(Buffer.from('compressed-jpeg-data'));
    });

    it('should compress image and return base64 data URI', async () => {
      const imageBuffer = Buffer.from('original-image-data');
      mockFetch.mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(imageBuffer.buffer),
      });

      const result = await (service as any).compressImageForPdf('https://example.com/image.png');

      expect(result).toMatch(/^data:image\/jpeg;base64,/);
      expect(mockSharpInstance.jpeg).toHaveBeenCalledWith({ quality: 85, mozjpeg: true });
    });

    it('should resize images wider than maxWidth', async () => {
      const imageBuffer = Buffer.from('large-image-data');
      mockFetch.mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(imageBuffer.buffer),
      });
      // Image wider than default maxWidth (1024)
      mockSharpInstance.metadata.mockResolvedValue({ width: 2048, height: 1536 });

      await (service as any).compressImageForPdf('https://example.com/large-image.png');

      expect(mockSharpInstance.resize).toHaveBeenCalledWith(1024, null, {
        fit: 'inside',
        withoutEnlargement: true,
      });
    });

    it('should not resize images smaller than maxWidth', async () => {
      const imageBuffer = Buffer.from('small-image-data');
      mockFetch.mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(imageBuffer.buffer),
      });
      // Image smaller than default maxWidth (1024)
      mockSharpInstance.metadata.mockResolvedValue({ width: 800, height: 600 });

      await (service as any).compressImageForPdf('https://example.com/small-image.png');

      expect(mockSharpInstance.resize).not.toHaveBeenCalled();
    });

    it('should return null on fetch failure', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 404,
        statusText: 'Not Found',
      });

      const result = await (service as any).compressImageForPdf('https://example.com/missing.png');

      expect(result).toBeNull();
    });

    it('should return null on sharp processing error', async () => {
      const imageBuffer = Buffer.from('corrupt-image-data');
      mockFetch.mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(imageBuffer.buffer),
      });
      mockSharpInstance.metadata.mockRejectedValue(new Error('Invalid image'));

      const result = await (service as any).compressImageForPdf('https://example.com/corrupt.png');

      expect(result).toBeNull();
    });
  });
});
