// @vitest-environment jsdom
/**
 * UserVideoList Component Unit Tests
 *
 * @since User Video Library v1.0 (Story 2)
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { UserVideoList } from '@/components/shared/ExportStudio/TimelineEditor/components/UserVideoList';
import type { UserVideo } from '@/lib/hooks/media/useUserVideos';

// Mock i18next
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback || key,
  }),
}));

const sampleVideos: UserVideo[] = [
  {
    id: 'video-1',
    name: 'My Outro',
    durationSeconds: 15.3,
    fileSizeBytes: 5242880,
    scope: 'global',
    mediaRef: { kind: 'gdrive', fileId: 'file-1', cachePolicy: 'immutable-long' },
    fileUrl: 'blob:test-1',
    createdAt: '2026-02-25T12:00:00Z',
  },
  {
    id: 'video-2',
    name: 'Book Intro',
    durationSeconds: 8.5,
    fileSizeBytes: 2097152,
    scope: 'book',
    mediaRef: { kind: 'gdrive', fileId: 'file-2', cachePolicy: 'immutable-long' },
    fileUrl: 'blob:test-2',
    createdAt: '2026-02-24T10:00:00Z',
  },
];

describe('UserVideoList', () => {
  it('renders video items with name and duration', () => {
    render(
      <UserVideoList
        videos={sampleVideos}
        isLoading={false}
        onSelect={vi.fn()}
      />
    );

    expect(screen.getByText('My Outro')).toBeInTheDocument();
    expect(screen.getByText('15.3s')).toBeInTheDocument();
    expect(screen.getByText('Book Intro')).toBeInTheDocument();
    expect(screen.getByText('8.5s')).toBeInTheDocument();
  });

  it('shows scope badges (Global / This Book)', () => {
    render(
      <UserVideoList
        videos={sampleVideos}
        isLoading={false}
        onSelect={vi.fn()}
      />
    );

    expect(screen.getByText('Global')).toBeInTheDocument();
    expect(screen.getByText('This Book')).toBeInTheDocument();
  });

  it('shows empty state when no videos', () => {
    render(
      <UserVideoList
        videos={[]}
        isLoading={false}
        onSelect={vi.fn()}
      />
    );

    expect(screen.getByText('No uploaded videos yet')).toBeInTheDocument();
  });

  it('shows loading state with skeleton placeholders', () => {
    const { container } = render(
      <UserVideoList
        videos={[]}
        isLoading={true}
        onSelect={vi.fn()}
      />
    );

    // Should render 3 skeleton elements
    const skeletons = container.querySelectorAll('.animate-pulse');
    expect(skeletons.length).toBe(3);
  });

  it('shows timeline indicator for existing videos', () => {
    render(
      <UserVideoList
        videos={sampleVideos}
        isLoading={false}
        onSelect={vi.fn()}
        existingVideoIds={new Set(['video-1'])}
      />
    );

    // video-1 should have the check indicator
    const checkElements = screen.getAllByLabelText('Already on timeline');
    expect(checkElements.length).toBe(1);
  });

  it('calls onSelect when video is clicked', () => {
    const onSelect = vi.fn();
    render(
      <UserVideoList
        videos={sampleVideos}
        isLoading={false}
        onSelect={onSelect}
      />
    );

    fireEvent.click(screen.getByText('My Outro'));

    expect(onSelect).toHaveBeenCalledWith(sampleVideos[0]);
  });

  it('renders file sizes correctly', () => {
    render(
      <UserVideoList
        videos={sampleVideos}
        isLoading={false}
        onSelect={vi.fn()}
      />
    );

    expect(screen.getByText('5.0 MB')).toBeInTheDocument();
    expect(screen.getByText('2.0 MB')).toBeInTheDocument();
  });
});
