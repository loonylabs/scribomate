// @vitest-environment jsdom
/**
 * PDFViewerModal Component Tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { PDFViewerModal } from '@/components/shared/modals/PDFViewerModal';

// Mock react-pdf
vi.mock('react-pdf', () => ({
  Document: ({ children, onLoadSuccess, onLoadError, file }: {
    children: React.ReactNode;
    onLoadSuccess?: (data: { numPages: number }) => void;
    onLoadError?: (error: Error) => void;
    file: string;
  }) => {
    // Simulate load success on mount
    if (onLoadSuccess && file) {
      setTimeout(() => onLoadSuccess({ numPages: 5 }), 0);
    }
    return <div data-testid="pdf-document">{children}</div>;
  },
  Page: ({ pageNumber, scale }: { pageNumber: number; scale: number }) => (
    <div data-testid="pdf-page" data-page={pageNumber} data-scale={scale}>
      Page {pageNumber}
    </div>
  ),
  pdfjs: {
    GlobalWorkerOptions: { workerSrc: '' },
    version: '4.0.0',
  },
}));

// Mock react-pdf styles
vi.mock('react-pdf/dist/Page/AnnotationLayer.css', () => ({}));
vi.mock('react-pdf/dist/Page/TextLayer.css', () => ({}));

// Mock i18next
vi.mock('react-i18next', () => ({
  // Required by modules that pull in the i18n config; without it the whole
  // suite fails to load rather than failing a test.
  initReactI18next: { type: '3rdParty', init: () => {} },
  useTranslation: () => ({
    t: (key: string, fallbackOrOptions?: string | { current?: number; total?: number }) => {
      if (typeof fallbackOrOptions === 'object' && fallbackOrOptions.current !== undefined) {
        return `${fallbackOrOptions.current} of ${fallbackOrOptions.total}`;
      }
      return typeof fallbackOrOptions === 'string' ? fallbackOrOptions : key;
    },
  }),
}));

// Mock createPortal
vi.mock('react-dom', async () => {
  const actual = await vi.importActual('react-dom');
  return {
    ...actual,
    createPortal: (node: React.ReactNode) => node,
  };
});

describe('PDFViewerModal', () => {
  const mockOnClose = vi.fn();
  const defaultProps = {
    visible: true,
    pdfUrl: 'https://example.com/test.pdf',
    bookTitle: 'Test Book Title',
    onClose: mockOnClose,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  describe('Visibility', () => {
    it('should not render when visible is false', () => {
      render(<PDFViewerModal {...defaultProps} visible={false} />);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('should not render when pdfUrl is null', () => {
      render(<PDFViewerModal {...defaultProps} pdfUrl={null} />);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('should render when visible and pdfUrl are provided', () => {
      render(<PDFViewerModal {...defaultProps} />);
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
  });

  describe('Toolbar', () => {
    it('should display book title', () => {
      render(<PDFViewerModal {...defaultProps} />);
      expect(screen.getByText('Test Book Title')).toBeInTheDocument();
    });

    it('should display fallback title when bookTitle is not provided', () => {
      render(<PDFViewerModal {...defaultProps} bookTitle={undefined} />);
      expect(screen.getByText('PDF Export')).toBeInTheDocument();
    });

    it('should have zoom controls', () => {
      render(<PDFViewerModal {...defaultProps} />);
      expect(screen.getByLabelText('Zoom out (-)')).toBeInTheDocument();
      expect(screen.getByLabelText('Zoom in (+)')).toBeInTheDocument();
      expect(screen.getByLabelText('Reset zoom')).toBeInTheDocument();
    });

    it('should have navigation controls', () => {
      render(<PDFViewerModal {...defaultProps} />);
      expect(screen.getByLabelText('Previous page (←)')).toBeInTheDocument();
      expect(screen.getByLabelText('Next page (→)')).toBeInTheDocument();
    });

    it('should have close button', () => {
      render(<PDFViewerModal {...defaultProps} />);
      expect(screen.getByLabelText('Close (Esc)')).toBeInTheDocument();
    });

    it('should have open in new tab button', () => {
      render(<PDFViewerModal {...defaultProps} />);
      expect(screen.getByLabelText('Open in new tab')).toBeInTheDocument();
    });
  });

  describe('Right Panel', () => {
    it('should render right panel when provided', () => {
      render(
        <PDFViewerModal
          {...defaultProps}
          rightPanel={<div data-testid="audio-section">Audio Content</div>}
        />
      );
      expect(screen.getByTestId('audio-section')).toBeInTheDocument();
      expect(screen.getByText('Audio Content')).toBeInTheDocument();
    });

    it('should not render right panel container when not provided', () => {
      const { container } = render(<PDFViewerModal {...defaultProps} />);
      // The right panel container has min-w-[320px] class
      expect(container.querySelector('.md\\:min-w-\\[320px\\]')).not.toBeInTheDocument();
    });

    it('should apply two-column layout when right panel is provided', () => {
      const { container } = render(
        <PDFViewerModal
          {...defaultProps}
          rightPanel={<div>Panel</div>}
        />
      );
      // Main content container should have flex-col md:flex-row
      const mainContent = container.querySelector('.md\\:flex-row');
      expect(mainContent).toBeInTheDocument();
    });
  });

  describe('Zoom Functionality', () => {
    it('should start at 100% zoom', () => {
      render(<PDFViewerModal {...defaultProps} />);
      expect(screen.getByLabelText('Reset zoom')).toHaveTextContent('100%');
    });

    it('should zoom in when clicking zoom in button', () => {
      render(<PDFViewerModal {...defaultProps} />);
      const zoomInButton = screen.getByLabelText('Zoom in (+)');

      fireEvent.click(zoomInButton);

      expect(screen.getByLabelText('Reset zoom')).toHaveTextContent('125%');
    });

    it('should zoom out when clicking zoom out button', () => {
      render(<PDFViewerModal {...defaultProps} />);
      const zoomOutButton = screen.getByLabelText('Zoom out (-)');

      fireEvent.click(zoomOutButton);

      expect(screen.getByLabelText('Reset zoom')).toHaveTextContent('75%');
    });

    it('should reset zoom when clicking zoom percentage', () => {
      render(<PDFViewerModal {...defaultProps} />);
      const zoomInButton = screen.getByLabelText('Zoom in (+)');
      const resetButton = screen.getByLabelText('Reset zoom');

      // Zoom in twice
      fireEvent.click(zoomInButton);
      fireEvent.click(zoomInButton);
      expect(resetButton).toHaveTextContent('150%');

      // Reset
      fireEvent.click(resetButton);
      expect(resetButton).toHaveTextContent('100%');
    });
  });

  describe('Close Functionality', () => {
    it('should call onClose when close button is clicked', () => {
      render(<PDFViewerModal {...defaultProps} />);
      const closeButton = screen.getByLabelText('Close (Esc)');

      fireEvent.click(closeButton);

      expect(mockOnClose).toHaveBeenCalledTimes(1);
    });

    it('should call onClose when backdrop is clicked', () => {
      render(<PDFViewerModal {...defaultProps} />);
      const dialog = screen.getByRole('dialog');

      fireEvent.click(dialog);

      expect(mockOnClose).toHaveBeenCalledTimes(1);
    });

    it('should call onClose when Escape key is pressed', () => {
      render(<PDFViewerModal {...defaultProps} />);

      fireEvent.keyDown(window, { key: 'Escape' });

      expect(mockOnClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('Keyboard Navigation', () => {
    it('should navigate to previous page with left arrow', async () => {
      render(<PDFViewerModal {...defaultProps} />);

      // Wait for document load
      await vi.waitFor(() => {
        expect(screen.getByTestId('pdf-document')).toBeInTheDocument();
      });

      // Go to page 2 first
      fireEvent.keyDown(window, { key: 'ArrowRight' });

      // Then go back
      fireEvent.keyDown(window, { key: 'ArrowLeft' });

      const page = screen.getByTestId('pdf-page');
      expect(page).toHaveAttribute('data-page', '1');
    });

    it('should zoom in with + key', () => {
      render(<PDFViewerModal {...defaultProps} />);

      fireEvent.keyDown(window, { key: '+' });

      expect(screen.getByLabelText('Reset zoom')).toHaveTextContent('125%');
    });

    it('should zoom out with - key', () => {
      render(<PDFViewerModal {...defaultProps} />);

      fireEvent.keyDown(window, { key: '-' });

      expect(screen.getByLabelText('Reset zoom')).toHaveTextContent('75%');
    });
  });

  describe('Open in New Tab', () => {
    it('should open PDF in new tab when button is clicked', () => {
      const mockWindowOpen = vi.spyOn(window, 'open').mockImplementation(() => null);

      render(<PDFViewerModal {...defaultProps} />);
      const openButton = screen.getByLabelText('Open in new tab');

      fireEvent.click(openButton);

      expect(mockWindowOpen).toHaveBeenCalledWith(
        'https://example.com/test.pdf',
        '_blank',
        'noopener,noreferrer'
      );

      mockWindowOpen.mockRestore();
    });
  });

  describe('PDF Document', () => {
    it('should render PDF document component', () => {
      render(<PDFViewerModal {...defaultProps} />);
      expect(screen.getByTestId('pdf-document')).toBeInTheDocument();
    });

    it('should render PDF page with correct page number', () => {
      render(<PDFViewerModal {...defaultProps} />);
      const page = screen.getByTestId('pdf-page');
      expect(page).toHaveAttribute('data-page', '1');
    });
  });

  describe('Design Token Compliance', () => {
    it('should use text-text-primary for toolbar text instead of hardcoded colors', () => {
      const { container } = render(<PDFViewerModal {...defaultProps} />);
      // Check that text-white is NOT used in toolbar buttons
      const toolbar = container.querySelector('.bg-panel.border-b');
      expect(toolbar).toBeInTheDocument();
      // Toolbar title should use text-text-primary
      const title = screen.getByText('Test Book Title');
      expect(title).toHaveClass('text-text-primary');
    });
  });
});
