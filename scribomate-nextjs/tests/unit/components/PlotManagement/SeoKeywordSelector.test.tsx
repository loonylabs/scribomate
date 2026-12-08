// @vitest-environment jsdom
/**
 * Tests for SeoKeywordSelector — flat-array variant (kwi03 post-QA).
 *
 * Dropdown is mocked with a lightweight stand-in that exposes
 * "pick-X" buttons. Fetch for batch-meta is stubbed globally so we
 * don't leak real network calls.
 */

import React from 'react';
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/components/PlotManagement/KeywordAutocompleteDropdown', () => ({
  KeywordAutocompleteDropdown: ({
    onSelect,
    disabledKeywords,
  }: {
    onSelect: (kw: string) => void;
    disabledKeywords: string[];
  }) => (
    <div data-testid="dropdown-mock">
      <button
        type="button"
        onClick={() => onSelect('DRACHE')}
        disabled={disabledKeywords.map((k) => k.toLowerCase()).includes('drache')}
      >
        pick-drache
      </button>
      <button type="button" onClick={() => onSelect('einhorn')}>
        pick-einhorn
      </button>
      <button type="button" onClick={() => onSelect('fee')}>
        pick-fee
      </button>
      <button type="button" onClick={() => onSelect('zauberer')}>
        pick-zauberer
      </button>
      <button type="button" onClick={() => onSelect('hexe')}>
        pick-hexe
      </button>
      <button type="button" onClick={() => onSelect('ritter')}>
        pick-ritter
      </button>
    </div>
  ),
}));

// Stub the batch-meta endpoint so tests don't hit network.
vi.mock('@/components/PlotManagement/KeywordTooltip', () => ({
  KeywordTooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('react-i18next', () => ({
  // Required by modules that pull in the i18n config; without it the whole
  // suite fails to load rather than failing a test.
  initReactI18next: { type: '3rdParty', init: () => {} },
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
}));

import { SeoKeywordSelector } from '@/components/PlotManagement/SeoKeywordSelector';
import type { SeoKeywordSelection } from '@/types/ScribomateBookData';

function buildValue(overrides: Partial<SeoKeywordSelection> = {}): SeoKeywordSelection {
  return {
    keywords: [],
    contentType: 'video',
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

const mockFetch = vi.fn<typeof fetch>(async () => ({
  ok: true,
  json: async () => ({ meta: [] }),
}) as Response);

describe('SeoKeywordSelector (flat-array)', () => {
  let onChange: ReturnType<typeof vi.fn<(value: SeoKeywordSelection) => void>>;

  beforeEach(() => {
    onChange = vi.fn<(value: SeoKeywordSelection) => void>();
    global.fetch = mockFetch as unknown as typeof fetch;
    mockFetch.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('first pick is appended to the empty list (lowercased)', () => {
    render(
      <SeoKeywordSelector
        value={undefined}
        onChange={onChange}
        bookType={null}
        language="de"
      />
    );

    fireEvent.click(screen.getByText('pick-drache'));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ keywords: ['drache'] })
    );
  });

  test('further picks append to the existing list', () => {
    render(
      <SeoKeywordSelector
        value={buildValue({ keywords: ['drache'] })}
        onChange={onChange}
        bookType={null}
        language="de"
      />
    );

    fireEvent.click(screen.getByText('pick-einhorn'));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ keywords: ['drache', 'einhorn'] })
    );
  });

  test('duplicate picks are rejected (button disabled)', () => {
    render(
      <SeoKeywordSelector
        value={buildValue({ keywords: ['drache'] })}
        onChange={onChange}
        bookType={null}
        language="de"
      />
    );

    expect(screen.getByText('pick-drache')).toBeDisabled();
  });

  test('enforces max of 5 keywords', () => {
    render(
      <SeoKeywordSelector
        value={buildValue({
          keywords: ['drache', 'einhorn', 'fee', 'zauberer', 'hexe'],
        })}
        onChange={onChange}
        bookType={null}
        language="de"
      />
    );

    // Dropdown should hide once the limit is reached.
    expect(screen.queryByTestId('dropdown-mock')).not.toBeInTheDocument();
    expect(screen.getByText(/Maximum erreicht/)).toBeInTheDocument();
  });

  test('remove-button clears a single keyword from the list', () => {
    render(
      <SeoKeywordSelector
        value={buildValue({ keywords: ['drache', 'einhorn', 'fee'] })}
        onChange={onChange}
        bookType={null}
        language="de"
      />
    );

    const removeButtons = screen.getAllByLabelText('Keyword entfernen');
    // Click the second chip's remove button (einhorn).
    fireEvent.click(removeButtons[1]);

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ keywords: ['drache', 'fee'] })
    );
  });

  test('content-type defaults from bookType mapping', () => {
    render(
      <SeoKeywordSelector
        value={undefined}
        onChange={onChange}
        bookType="childrens_book"
        language="de"
      />
    );

    const videoRadio = screen.getAllByRole('radio')[0];
    expect(videoRadio).toHaveAttribute('aria-checked', 'true');
  });

  test('stored content-type overrides bookType default', () => {
    render(
      <SeoKeywordSelector
        value={buildValue({ contentType: 'audio' })}
        onChange={onChange}
        bookType="childrens_book"
        language="de"
      />
    );

    const radios = screen.getAllByRole('radio');
    expect(radios[1]).toHaveAttribute('aria-checked', 'true');
  });

  test('batch meta fetch is called when keywords change', async () => {
    render(
      <SeoKeywordSelector
        value={buildValue({ keywords: ['drache', 'einhorn'] })}
        onChange={onChange}
        bookType={null}
        language="de"
      />
    );

    // Let the useEffect flush + microtasks settle.
    await Promise.resolve();

    expect(mockFetch).toHaveBeenCalledWith(
      '/api/seo/keywords/meta',
      expect.objectContaining({ method: 'POST' })
    );
    const body = JSON.parse(mockFetch.mock.calls[0][1]!.body as string);
    expect(body.keywords).toEqual(['drache', 'einhorn']);
    expect(body.language).toBe('de');
    expect(body.contentType).toBe('video');
  });
});
