// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import { HeroBookStack } from '@/components/Landing/HeroBookStack';

// framer-motion → plain divs (strip animation props so no DOM warnings)
vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  },
}));

const GERMAN_TITLE_WORDS = /Drachenberg|Stimmen|alten Stadt|Mondlicht|Nordwind/;

describe('HeroBookStack — localized cover titles', () => {
  it('does NOT render German book titles on the English landing page', () => {
    const { container } = render(<HeroBookStack locale="en" />);
    expect(container.textContent).not.toMatch(GERMAN_TITLE_WORDS);
  });

  it('renders German book titles on the German landing page', () => {
    const { container } = render(<HeroBookStack locale="de" />);
    expect(container.textContent).toMatch(GERMAN_TITLE_WORDS);
  });
});
