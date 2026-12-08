// @vitest-environment jsdom
/**
 * parseMarkdownBold — shared **bold** renderer used by JudyMessage + JudyFaqView.
 */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import { parseMarkdownBold } from '@/components/Judy/parseMarkdownBold';

describe('parseMarkdownBold', () => {
  it('wraps **bold** segments in <strong> and keeps the plain text', () => {
    const { container } = render(<p>{parseMarkdownBold('a **bold** c')}</p>);
    expect(container.querySelector('strong')?.textContent).toBe('bold');
    expect(container.textContent).toBe('a bold c');
  });

  it('renders plain text unchanged', () => {
    const { container } = render(<p>{parseMarkdownBold('no markup here')}</p>);
    expect(container.querySelector('strong')).toBeNull();
    expect(container.textContent).toBe('no markup here');
  });
});
