// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CommandInput } from '@/components/shared/CommandInput';
import React from 'react';

// Mock dependencies
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, def: string) => def }),
}));

vi.mock('@/components/shared/ChatInput', () => ({
  ChatInput: () => <textarea data-testid="chat-input" />,
}));

vi.mock('@/components/shared/ModelSelectorSendButton', () => ({
  ModelSelectorSendButton: () => <button data-testid="send-button">Send</button>,
}));

describe('CommandInput', () => {
  const defaultProps = {
    value: '',
    onChange: vi.fn(),
    onSubmit: vi.fn(),
    useCase: 'generate-beats' as const,
  };

  describe('Rendering', () => {
    it('should render the component', () => {
      const { container } = render(<CommandInput {...defaultProps} />);
      expect(container.querySelector('.command-input')).toBeInTheDocument();
    });

    it('should render ChatInput and SendButton', () => {
      render(<CommandInput {...defaultProps} />);
      expect(screen.getByTestId('chat-input')).toBeInTheDocument();
      expect(screen.getByTestId('send-button')).toBeInTheDocument();
    });
  });

  describe('Header - Title & Subtitle Display', () => {
    it('should render title when provided', () => {
      render(
        <CommandInput
          {...defaultProps}
          title="1. Story Beats"
          isCollapsed={false}
        />
      );
      expect(screen.getByText('1. Story Beats')).toBeInTheDocument();
    });

    it('should render subtitle when provided', () => {
      render(
        <CommandInput
          {...defaultProps}
          subtitle="Define key story moments"
          isCollapsed={false}
        />
      );
      expect(screen.getByText('Define key story moments')).toBeInTheDocument();
    });

    it('should render both title and subtitle', () => {
      render(
        <CommandInput
          {...defaultProps}
          title="1. Story Beats"
          subtitle="Define key story moments - Chapter 1"
          isCollapsed={false}
        />
      );
      expect(screen.getByText('1. Story Beats')).toBeInTheDocument();
      expect(screen.getByText('Define key story moments - Chapter 1')).toBeInTheDocument();
    });

    it('should not render header elements without title/subtitle', () => {
      render(<CommandInput {...defaultProps} />);
      expect(screen.queryByText(/Story Beats/)).not.toBeInTheDocument();
    });
  });

  describe('Header Animation - Collapsed State', () => {
    it('should show header when isCollapsed is false', () => {
      const { container } = render(
        <CommandInput
          {...defaultProps}
          title="1. Story Beats"
          isCollapsed={false}
        />
      );
      const wrapper = container.querySelector('.command-input');
      const headerDiv = wrapper?.children[0] as HTMLElement;
      expect(headerDiv).toHaveClass('max-h-24');
    });

    it('should hide header when isCollapsed is true', () => {
      const { container } = render(
        <CommandInput
          {...defaultProps}
          title="1. Story Beats"
          isCollapsed={true}
        />
      );
      const wrapper = container.querySelector('.command-input');
      const headerDiv = wrapper?.children[0] as HTMLElement;
      expect(headerDiv).toHaveClass('max-h-0');
    });

    it('should apply transition classes for smooth animation', () => {
      const { container } = render(
        <CommandInput
          {...defaultProps}
          title="1. Story Beats"
          isCollapsed={false}
        />
      );
      const wrapper = container.querySelector('.command-input');
      const headerDiv = wrapper?.children[0] as HTMLElement;
      expect(headerDiv).toHaveClass('transition-all');
      expect(headerDiv).toHaveClass('duration-500');
      expect(headerDiv).toHaveClass('overflow-hidden');
    });

    it('should have correct padding when header is expanded', () => {
      const { container } = render(
        <CommandInput
          {...defaultProps}
          title="1. Story Beats"
          isCollapsed={false}
        />
      );
      const wrapper = container.querySelector('.command-input');
      const headerDiv = wrapper?.children[0] as HTMLElement;
      expect(headerDiv).toHaveClass('p-5');
      expect(headerDiv).toHaveClass('pb-2');
    });

    it('should have no padding when header is collapsed', () => {
      const { container } = render(
        <CommandInput
          {...defaultProps}
          title="1. Story Beats"
          isCollapsed={true}
        />
      );
      const wrapper = container.querySelector('.command-input');
      const headerDiv = wrapper?.children[0] as HTMLElement;
      expect(headerDiv).toHaveClass('p-0');
    });
  });

  describe('Input Area Padding', () => {
    it('should have side padding when header is shown', () => {
      const { container } = render(
        <CommandInput
          {...defaultProps}
          title="1. Story Beats"
          isCollapsed={false}
        />
      );
      const wrapper = container.querySelector('.command-input');
      const inputArea = wrapper?.children[1] as HTMLElement;
      expect(inputArea).toHaveClass('px-5');
      expect(inputArea).toHaveClass('pb-3');
    });

    it('should not have extra padding when header is not shown', () => {
      const { container } = render(
        <CommandInput
          {...defaultProps}
          isCollapsed={true}
        />
      );
      const wrapper = container.querySelector('.command-input');
      const inputArea = wrapper?.children[0] as HTMLElement;
      expect(inputArea).not.toHaveClass('px-5');
    });
  });

  describe('Footer Rendering', () => {
    it('should render footer when provided', () => {
      render(
        <CommandInput
          {...defaultProps}
          footer={<div data-testid="footer">Footer Content</div>}
        />
      );
      expect(screen.getByTestId('footer')).toBeInTheDocument();
    });

    it('should not render footer when not provided', () => {
      render(<CommandInput {...defaultProps} />);
      expect(screen.queryByTestId('footer')).not.toBeInTheDocument();
    });

    it('should have correct padding when header is shown and footer exists', () => {
      const { container } = render(
        <CommandInput
          {...defaultProps}
          title="Test"
          isCollapsed={false}
          footer={<div data-testid="footer">Footer</div>}
        />
      );
      const footerContainer = screen.getByTestId('footer').parentElement;
      expect(footerContainer).toHaveClass('px-5');
    });

    it('should have different padding when header is not shown and footer exists', () => {
      const { container } = render(
        <CommandInput
          {...defaultProps}
          isCollapsed={true}
          footer={<div data-testid="footer">Footer</div>}
        />
      );
      const footerContainer = screen.getByTestId('footer').parentElement;
      expect(footerContainer).toHaveClass('px-3');
    });
  });

  describe('Disabled State', () => {
    it('should apply opacity when isDisabled is true', () => {
      const { container } = render(
        <CommandInput {...defaultProps} isDisabled={true} />
      );
      const wrapper = container.querySelector('.command-input');
      expect(wrapper).toHaveClass('opacity-60');
      expect(wrapper).toHaveClass('pointer-events-none');
    });

    it('should not apply opacity when isDisabled is false', () => {
      const { container } = render(
        <CommandInput {...defaultProps} isDisabled={false} />
      );
      const wrapper = container.querySelector('.command-input');
      expect(wrapper).not.toHaveClass('opacity-60');
    });
  });

  describe('Overlay State', () => {
    it('should show overlay when showOverlay is true', () => {
      const { container } = render(
        <CommandInput {...defaultProps} showOverlay={true} />
      );
      const overlay = container.querySelector('[class*="backdrop-blur-sm"]');
      expect(overlay).toBeInTheDocument();
    });

    it('should apply opacity to wrapper when overlay is shown', () => {
      const { container } = render(
        <CommandInput {...defaultProps} showOverlay={true} />
      );
      const wrapper = container.querySelector('.command-input');
      expect(wrapper).toHaveClass('opacity-60');
    });

    it('should show overlay text', () => {
      render(
        <CommandInput
          {...defaultProps}
          showOverlay={true}
          overlayText="Processing..."
        />
      );
      expect(screen.getByText('Processing...')).toBeInTheDocument();
    });

    it('should show default overlay text when not provided', () => {
      render(
        <CommandInput
          {...defaultProps}
          showOverlay={true}
        />
      );
      expect(screen.getByText('Processing...')).toBeInTheDocument();
    });
  });

  describe('Styling & Classes', () => {
    it('should have correct base classes', () => {
      const { container } = render(<CommandInput {...defaultProps} />);
      const wrapper = container.querySelector('.command-input');
      expect(wrapper).toHaveClass('relative');
      expect(wrapper).toHaveClass('group');
      expect(wrapper).toHaveClass('rounded-2xl');
      expect(wrapper).toHaveClass('bg-surface');
      expect(wrapper).toHaveClass('border');
      expect(wrapper).toHaveClass('transition-all');
      expect(wrapper).toHaveClass('duration-500');
      expect(wrapper).toHaveClass('w-full');
    });

    it('should have dark mode classes', () => {
      const { container } = render(<CommandInput {...defaultProps} />);
      const wrapper = container.querySelector('.command-input');
      expect(wrapper).toHaveClass('dark:bg-panel');
    });

    it('should have focus-within styles', () => {
      const { container } = render(<CommandInput {...defaultProps} />);
      const wrapper = container.querySelector('.command-input');
      expect(wrapper).toHaveClass('focus-within:border-primary/50');
      expect(wrapper).toHaveClass('focus-within:ring-1');
      expect(wrapper).toHaveClass('focus-within:ring-primary/20');
    });

    it('should have shadow classes', () => {
      const { container } = render(<CommandInput {...defaultProps} />);
      const wrapper = container.querySelector('.command-input');
      expect(wrapper).toHaveClass('shadow-sm');
      expect(wrapper).toHaveClass('dark:shadow-[0_4px_20px_-2px_rgba(0,0,0,0.5)]');
    });
  });

  describe('Title Styling', () => {
    it('should have correct title classes', () => {
      render(
        <CommandInput
          {...defaultProps}
          title="1. Story Beats"
          isCollapsed={false}
        />
      );
      const title = screen.getByText('1. Story Beats');
      expect(title).toHaveClass('text-base');
      expect(title).toHaveClass('font-serif');
      expect(title).toHaveClass('font-bold');
      expect(title).toHaveClass('text-text-primary');
    });

    it('should have correct subtitle classes', () => {
      render(
        <CommandInput
          {...defaultProps}
          subtitle="Define key story moments"
          isCollapsed={false}
        />
      );
      const subtitle = screen.getByText('Define key story moments');
      expect(subtitle).toHaveClass('text-xs');
      expect(subtitle).toHaveClass('text-text-secondary');
    });
  });
});
