// @vitest-environment jsdom
/**
 * VideoPickerModal Tab Integration Unit Tests
 *
 * Tests the tabbed interface (AI Videos / My Videos).
 *
 * @since User Video Library v1.0 (Story 2)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VideoPickerModal, type AvailableVideo } from '@/components/shared/ExportStudio/TimelineEditor/components/VideoPickerModal';

// =============================================================================
// Mocks
// =============================================================================

// Mock i18next
vi.mock('react-i18next', () => ({
  // Required by modules that pull in the i18n config; without it the whole
  // suite fails to load rather than failing a test.
  initReactI18next: { type: '3rdParty', init: () => {} },
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback || key,
  }),
}));

// Mock createPortal so we can test content in JSDOM
vi.mock('react-dom', async () => {
  const actual = await vi.importActual('react-dom');
  return {
    ...actual,
    createPortal: (node: React.ReactNode) => node,
  };
});

// Mock useUserVideos hook
const mockUploadVideo = vi.fn();
const mockRefresh = vi.fn();
vi.mock('@/lib/hooks/media/useUserVideos', () => ({
  useUserVideos: () => ({
    videos: [],
    isLoading: false,
    error: null,
    uploadVideo: mockUploadVideo,
    isUploading: false,
    uploadError: null,
    refresh: mockRefresh,
  }),
}));

// Mock child components to simplify testing
vi.mock('@/components/shared/ExportStudio/TimelineEditor/components/VideoUploadDropzone', () => ({
  VideoUploadDropzone: (props: any) => (
    <div data-testid="video-upload-dropzone">VideoUploadDropzone</div>
  ),
}));

vi.mock('@/components/shared/ExportStudio/TimelineEditor/components/UserVideoList', () => ({
  UserVideoList: (props: any) => (
    <div data-testid="user-video-list">UserVideoList</div>
  ),
}));

// =============================================================================
// Test data
// =============================================================================

const sampleAiVideos: AvailableVideo[] = [
  {
    momentId: 'moment-1',
    sectionId: 'section-1',
    sectionName: 'Chapter 1',
    momentTitle: 'Dragon Scene',
    videoUrl: '/video/1.mp4',
    durationSeconds: 5.2,
  },
  {
    momentId: 'moment-2',
    sectionId: 'section-1',
    sectionName: 'Chapter 1',
    momentTitle: 'Castle Scene',
    videoUrl: '/video/2.mp4',
    durationSeconds: 4.8,
  },
];

const defaultProps = {
  visible: true,
  onClose: vi.fn(),
  availableVideos: sampleAiVideos,
  onSelect: vi.fn(),
  existingVideoMomentIds: [] as string[],
  bookId: 'book-1',
};

// =============================================================================
// Tests
// =============================================================================

describe('VideoPickerModal (tabs)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders tab bar with AI Videos and My Videos tabs', () => {
    render(<VideoPickerModal {...defaultProps} />);

    expect(screen.getByText('AI Videos')).toBeInTheDocument();
    expect(screen.getByText('My Videos')).toBeInTheDocument();
  });

  it('defaults to AI Videos tab', () => {
    render(<VideoPickerModal {...defaultProps} />);

    // AI Videos tab should show TTV content
    expect(screen.getByText('Dragon Scene')).toBeInTheDocument();
    expect(screen.getByText('Castle Scene')).toBeInTheDocument();

    // My Videos components should not be visible
    expect(screen.queryByTestId('video-upload-dropzone')).not.toBeInTheDocument();
    expect(screen.queryByTestId('user-video-list')).not.toBeInTheDocument();
  });

  it('switches to My Videos tab on click', () => {
    render(<VideoPickerModal {...defaultProps} />);

    fireEvent.click(screen.getByText('My Videos'));

    // AI Videos content should be hidden
    expect(screen.queryByText('Dragon Scene')).not.toBeInTheDocument();

    // My Videos components should be visible
    expect(screen.getByTestId('video-upload-dropzone')).toBeInTheDocument();
    expect(screen.getByTestId('user-video-list')).toBeInTheDocument();
  });

  it('AI Videos tab shows existing TTV video content', () => {
    render(<VideoPickerModal {...defaultProps} />);

    // Section header (appears for both videos under same section)
    expect(screen.getAllByText('Chapter 1').length).toBeGreaterThanOrEqual(1);
    // Videos
    expect(screen.getByText('Dragon Scene')).toBeInTheDocument();
    expect(screen.getByText('Castle Scene')).toBeInTheDocument();
  });

  it('shows empty state on AI Videos tab when no videos', () => {
    render(<VideoPickerModal {...defaultProps} availableVideos={[]} />);

    expect(
      screen.getByText('No videos available. Generate videos in the AI Video tab first.')
    ).toBeInTheDocument();
  });

  it('switches back to AI Videos tab', () => {
    render(<VideoPickerModal {...defaultProps} />);

    // Go to My Videos
    fireEvent.click(screen.getByText('My Videos'));
    expect(screen.getByTestId('video-upload-dropzone')).toBeInTheDocument();

    // Go back to AI Videos
    fireEvent.click(screen.getByText('AI Videos'));
    expect(screen.getByText('Dragon Scene')).toBeInTheDocument();
    expect(screen.queryByTestId('video-upload-dropzone')).not.toBeInTheDocument();
  });

  it('does not render when visible is false', () => {
    render(<VideoPickerModal {...defaultProps} visible={false} />);

    expect(screen.queryByText('Add Video')).not.toBeInTheDocument();
  });

  it('calls onClose when cancel button is clicked', () => {
    const onClose = vi.fn();
    render(<VideoPickerModal {...defaultProps} onClose={onClose} />);

    fireEvent.click(screen.getByText('Cancel'));
    expect(onClose).toHaveBeenCalled();
  });

  it('calls onSelect and onClose when an AI video is clicked', () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(<VideoPickerModal {...defaultProps} onSelect={onSelect} onClose={onClose} />);

    fireEvent.click(screen.getByText('Dragon Scene'));

    expect(onSelect).toHaveBeenCalledWith(sampleAiVideos[0]);
    expect(onClose).toHaveBeenCalled();
  });
});
