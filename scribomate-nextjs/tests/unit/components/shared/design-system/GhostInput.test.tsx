// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { GhostInput } from '@/components/shared/design-system/GhostInput';
import React from 'react';

describe('GhostInput', () => {
  it('should render an input by default', () => {
    render(<GhostInput placeholder="Test Input" />);
    const input = screen.getByPlaceholderText('Test Input');
    expect(input.tagName).toBe('INPUT');
    expect(input).toHaveClass('bg-transparent');
  });

  it('should render a textarea when multiline is true', () => {
    render(<GhostInput multiline placeholder="Test Textarea" />);
    const textarea = screen.getByPlaceholderText('Test Textarea');
    expect(textarea.tagName).toBe('TEXTAREA');
  });

  it('should apply font-serif when serif prop is true', () => {
    render(<GhostInput serif placeholder="Serif Input" />);
    const input = screen.getByPlaceholderText('Serif Input');
    expect(input).toHaveClass('font-serif');
  });

  it('should apply custom className', () => {
    render(<GhostInput className="custom-test" placeholder="Input" />);
    const input = screen.getByPlaceholderText('Input');
    expect(input).toHaveClass('custom-test');
  });
});
