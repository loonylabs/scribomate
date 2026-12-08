// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SmartOptionsBar } from '@/components/whiteboard/SmartOptionsBar';
import React from 'react';

// Mock translation
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, def: string) => def }),
}));

describe('SmartOptionsBar', () => {
  it('should return null if no options are provided', () => {
    const { container } = render(
      <SmartOptionsBar options={[]} onOptionClick={() => {}} />
    );
    expect(container.firstChild).toBeNull();
  });

  it('should render the provided options', () => {
    const options = ['Option A', 'Option B'];
    render(<SmartOptionsBar options={options} onOptionClick={() => {}} />);
    
    expect(screen.getByText('Option A')).toBeDefined();
    expect(screen.getByText('Option B')).toBeDefined();
  });

  it('should call onOptionClick when an option is clicked', () => {
    const options = ['Option A'];
    const handleClick = vi.fn();
    render(<SmartOptionsBar options={options} onOptionClick={handleClick} />);
    
    fireEvent.click(screen.getByText('Option A'));
    expect(handleClick).toHaveBeenCalledWith('Option A', 0);
  });

  it('should apply special styling for the 3rd option when showTopicSwitch is true', () => {
    const options = ['1', '2', '3'];
    render(<SmartOptionsBar options={options} onOptionClick={() => {}} showTopicSwitch={true} />);
    
    const thirdButton = screen.getByText('3');
    expect(thirdButton.className).toContain('bg-amber-50');
  });

  it('should apply disabled styling and prevent clicks when disabled is true', () => {
    const options = ['Option A'];
    const handleClick = vi.fn();
    render(<SmartOptionsBar options={options} onOptionClick={handleClick} disabled={true} />);
    
    const button = screen.getByText('Option A');
    expect(button).toBeDisabled();
    expect(button.className).toContain('cursor-not-allowed');
    
    fireEvent.click(button);
    expect(handleClick).not.toHaveBeenCalled();
  });

  it('should apply faded class when isFaded is true', () => {
    const options = ['Option A'];
    const { container } = render(
      <SmartOptionsBar options={options} onOptionClick={() => {}} isFaded={true} />
    );
    
    expect(container.firstChild).toHaveClass('opacity-50');
  });
});
