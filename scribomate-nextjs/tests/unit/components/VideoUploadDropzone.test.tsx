// @vitest-environment jsdom
/**
 * VideoUploadDropzone Component Unit Tests
 *
 * @since User Video Library v1.0 (Story 2)
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VideoUploadDropzone } from '@/components/shared/ExportStudio/TimelineEditor/components/VideoUploadDropzone';

// Mock i18next
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback || key,
  }),
}));

describe('VideoUploadDropzone', () => {
  const defaultProps = {
    onUpload: vi.fn().mockResolvedValue(undefined),
    isUploading: false,
    uploadError: null,
  };

  it('renders dropzone with constraints text', () => {
    render(<VideoUploadDropzone {...defaultProps} />);

    expect(screen.getByText('Drop video here or click to browse')).toBeInTheDocument();
    expect(screen.getByText('MP4, max 50 MB, max 60s')).toBeInTheDocument();
  });

  it('shows Global scope selector by default', () => {
    render(<VideoUploadDropzone {...defaultProps} />);

    expect(screen.getByText('Global')).toBeInTheDocument();
  });

  it('shows This Book option when bookId is provided', () => {
    render(<VideoUploadDropzone {...defaultProps} bookId="book-1" />);

    expect(screen.getByText('Global')).toBeInTheDocument();
    expect(screen.getByText('This Book')).toBeInTheDocument();
  });

  it('does not show This Book option when bookId is not provided', () => {
    render(<VideoUploadDropzone {...defaultProps} />);

    expect(screen.queryByText('This Book')).not.toBeInTheDocument();
  });

  it('shows spinner when isUploading is true', () => {
    render(<VideoUploadDropzone {...defaultProps} isUploading={true} />);

    expect(screen.getByText('Uploading...')).toBeInTheDocument();
    expect(screen.queryByText('Drop video here or click to browse')).not.toBeInTheDocument();
  });

  it('shows error message for invalidFormat', () => {
    render(<VideoUploadDropzone {...defaultProps} uploadError="invalidFormat" />);

    expect(screen.getByText('Only MP4 files are supported')).toBeInTheDocument();
  });

  it('shows error message for fileTooLarge', () => {
    render(<VideoUploadDropzone {...defaultProps} uploadError="fileTooLarge" />);

    expect(screen.getByText('File too large (max 50 MB)')).toBeInTheDocument();
  });

  it('shows error message for tooLong', () => {
    render(<VideoUploadDropzone {...defaultProps} uploadError="tooLong" />);

    expect(screen.getByText('Video too long (max 60s)')).toBeInTheDocument();
  });

  it('shows raw error message for unknown errors', () => {
    render(<VideoUploadDropzone {...defaultProps} uploadError="Something went wrong" />);

    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
  });

  it('toggles scope when clicking This Book button', () => {
    render(<VideoUploadDropzone {...defaultProps} bookId="book-1" />);

    const bookButton = screen.getByText('This Book');
    fireEvent.click(bookButton);

    // The This Book button should now be active (verified by class change)
    expect(bookButton.className).toContain('bg-green-100');
  });
});
