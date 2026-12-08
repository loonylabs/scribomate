// @vitest-environment jsdom
/**
 * Unit tests for InlineEditTitle component
 *
 * Covered: display mode, enter-edit, Enter-save, blur-save, Escape-cancel,
 * double-save guard (Enter → blur race), save failure (stays in edit mode),
 * disabled state.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { InlineEditTitle } from '@/components/design-system/InlineEditTitle';

const TITLE = 'My Chapter';

describe('InlineEditTitle', () => {
  let onSave: ReturnType<typeof vi.fn<(newValue: string) => Promise<void>>>;

  beforeEach(() => {
    onSave = vi.fn<(newValue: string) => Promise<void>>();
  });

  it('renders title in display mode by default', () => {
    render(<InlineEditTitle value={TITLE} onSave={onSave} />);
    expect(screen.getByText(TITLE)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('switches to edit mode on title click', () => {
    render(<InlineEditTitle value={TITLE} onSave={onSave} />);
    fireEvent.click(screen.getByText(TITLE));
    expect(screen.getByRole('textbox')).toHaveValue(TITLE);
  });

  it('switches to edit mode on pen icon click', () => {
    render(<InlineEditTitle value={TITLE} onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: `${TITLE} umbenennen` }));
    expect(screen.getByRole('textbox')).toHaveValue(TITLE);
  });

  it('calls onSave with trimmed value and exits edit mode on Enter', async () => {
    onSave.mockResolvedValueOnce(undefined);
    render(<InlineEditTitle value={TITLE} onSave={onSave} />);
    fireEvent.click(screen.getByText(TITLE));
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: '  New Title  ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('New Title'));
    await waitFor(() => expect(screen.queryByRole('textbox')).not.toBeInTheDocument());
  });

  it('calls onSave on blur when value changed', async () => {
    onSave.mockResolvedValueOnce(undefined);
    render(<InlineEditTitle value={TITLE} onSave={onSave} />);
    fireEvent.click(screen.getByText(TITLE));
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'Blur Title' } });
    fireEvent.blur(input);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('Blur Title'));
  });

  it('does NOT call onSave twice on Enter+blur race (double-save guard)', async () => {
    let resolve!: () => void;
    const promise = new Promise<void>((r) => { resolve = r; });
    onSave.mockReturnValueOnce(promise);

    render(<InlineEditTitle value={TITLE} onSave={onSave} />);
    fireEvent.click(screen.getByText(TITLE));
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'Updated' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    // blur fires while save is still in flight
    fireEvent.blur(input);
    resolve();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  });

  it('cancels edit mode on Escape without calling onSave', () => {
    render(<InlineEditTitle value={TITLE} onSave={onSave} />);
    fireEvent.click(screen.getByText(TITLE));
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('stays in edit mode on save failure so the user can retry', async () => {
    onSave.mockRejectedValueOnce(new Error('Network error'));
    render(<InlineEditTitle value={TITLE} onSave={onSave} />);
    fireEvent.click(screen.getByText(TITLE));
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'Bad Title' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  it('does not enter edit mode and hides pen icon when disabled', () => {
    render(<InlineEditTitle value={TITLE} onSave={onSave} disabled />);
    fireEvent.click(screen.getByText(TITLE));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('does not call onSave when value is unchanged', async () => {
    render(<InlineEditTitle value={TITLE} onSave={onSave} />);
    fireEvent.click(screen.getByText(TITLE));
    // Press Enter without changing anything → cancel (value equals original)
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
    await waitFor(() => expect(screen.queryByRole('textbox')).not.toBeInTheDocument());
    expect(onSave).not.toHaveBeenCalled();
  });
});
