// @vitest-environment jsdom
/**
 * MiraKidInfoChip — empty vs filled rendering.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { MiraKidInfoChip } from '@/components/MiraCards/MiraKidInfoChip';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'de' } }),
}));

describe('MiraKidInfoChip', () => {
  it('shows missing-state when name is null', () => {
    const { container } = render(<MiraKidInfoChip name={null} age={null} onEdit={vi.fn()} />);
    expect(container.textContent).toContain('miraCards.kidChip.missing');
  });

  it('shows missing-state when age is null even if name set', () => {
    const { container } = render(
      <MiraKidInfoChip name="Marit" age={null} onEdit={vi.fn()} />,
    );
    expect(container.textContent).toContain('miraCards.kidChip.missing');
  });

  it('shows filled state with name + age when both set', () => {
    const { container } = render(
      <MiraKidInfoChip name="Marit" age={5} onEdit={vi.fn()} />,
    );
    expect(container.textContent).toContain('Marit');
    expect(container.textContent).toContain('5');
  });

  it('does not render a hardcoded German "Jahre" literal (age suffix must be a translation key)', () => {
    const { container } = render(
      <MiraKidInfoChip name="Marit" age={5} onEdit={vi.fn()} />,
    );
    expect(container.textContent).not.toContain('Jahre');
    expect(container.textContent).toContain('miraCards.kidChip.years');
  });

  it('triggers onEdit when edit button clicked', () => {
    const onEdit = vi.fn();
    render(<MiraKidInfoChip name="Marit" age={5} onEdit={onEdit} />);
    const button = screen.getByText('miraCards.kidChip.edit');
    fireEvent.click(button);
    expect(onEdit).toHaveBeenCalled();
  });
});
