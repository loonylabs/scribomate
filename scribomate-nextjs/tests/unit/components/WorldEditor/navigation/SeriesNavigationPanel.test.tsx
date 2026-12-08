// @vitest-environment jsdom
/**
 * SeriesNavigationPanel Component Tests
 *
 * Tests for the series navigation panel in the World Editor sidepanel.
 *
 * @since World Editor Restructure
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

// Mock dependencies
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback || key,
  }),
}));

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

vi.mock('@/components/design-system', () => ({
  Button: ({ children, onClick, ...props }: any) => (
    <button onClick={onClick} data-testid="button" {...props}>
      {children}
    </button>
  ),
}));

vi.mock('@/lib/utils', () => ({
  cn: (...args: any[]) => args.filter(Boolean).join(' '),
}));

import { SeriesNavigationPanel } from '@/components/WorldEditor/navigation/SeriesNavigationPanel';
import type { Series } from '@/types/series.types';

const mockSeries: Series[] = [
  {
    id: 'series-1',
    userId: 'user-1',
    worldId: 'world-1',
    title: 'Fantasy Series',
    description: 'A fantasy adventure',
    status: 'active',
    seriesData: {},
    displayOrder: 1,
    createdAt: '2024-01-01',
    updatedAt: '2024-01-01',
  },
  {
    id: 'series-2',
    userId: 'user-1',
    worldId: 'world-1',
    title: 'Draft Series',
    description: '',
    status: 'draft',
    seriesData: {},
    displayOrder: 2,
    createdAt: '2024-01-02',
    updatedAt: '2024-01-02',
  },
];

describe('SeriesNavigationPanel', () => {
  const defaultProps = {
    series: mockSeries,
    isLoading: false,
    onCreateSeries: vi.fn(),
    isExpanded: true,
    onToggle: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders panel header with series count', () => {
    render(<SeriesNavigationPanel {...defaultProps} />);

    expect(screen.getByText('Series')).toBeDefined();
    expect(screen.getByText('(2)')).toBeDefined();
  });

  it('renders series list when expanded', () => {
    render(<SeriesNavigationPanel {...defaultProps} />);

    expect(screen.getByText('Fantasy Series')).toBeDefined();
    expect(screen.getByText('Draft Series')).toBeDefined();
    expect(screen.getByText('A fantasy adventure')).toBeDefined();
  });

  it('shows status badges', () => {
    render(<SeriesNavigationPanel {...defaultProps} />);

    expect(screen.getByText('Active')).toBeDefined();
    expect(screen.getByText('Draft')).toBeDefined();
  });

  it('does not show list when collapsed', () => {
    render(<SeriesNavigationPanel {...defaultProps} isExpanded={false} />);

    expect(screen.queryByText('Fantasy Series')).toBeNull();
    expect(screen.queryByText('Draft Series')).toBeNull();
  });

  it('calls onToggle when header is clicked', () => {
    const onToggle = vi.fn();
    render(<SeriesNavigationPanel {...defaultProps} onToggle={onToggle} />);

    // Header is the first button containing "Series" text
    const buttons = screen.getAllByRole('button');
    const header = buttons.find(btn => btn.textContent?.includes('Series') && btn.textContent?.includes('('));
    fireEvent.click(header!);

    expect(onToggle).toHaveBeenCalled();
  });

  it('navigates to series manager when series is clicked', () => {
    render(<SeriesNavigationPanel {...defaultProps} />);

    const seriesButton = screen.getByText('Fantasy Series').closest('button');
    fireEvent.click(seriesButton!);

    expect(mockPush).toHaveBeenCalledWith('/series-manager?seriesId=series-1');
  });

  it('calls onCreateSeries when New Series button is clicked', () => {
    const onCreateSeries = vi.fn();
    render(<SeriesNavigationPanel {...defaultProps} onCreateSeries={onCreateSeries} />);

    const createButton = screen.getByText('New Series');
    fireEvent.click(createButton);

    expect(onCreateSeries).toHaveBeenCalled();
  });

  it('shows loading state', () => {
    render(<SeriesNavigationPanel {...defaultProps} series={[]} isLoading={true} />);

    expect(screen.getByText('Loading series...')).toBeDefined();
  });

  it('shows empty state when no series', () => {
    render(<SeriesNavigationPanel {...defaultProps} series={[]} />);

    expect(screen.getByText('No series yet')).toBeDefined();
    expect(screen.getByText('Create a series to organize your books')).toBeDefined();
  });
});
