// @vitest-environment jsdom
/**
 * Unit tests for BookTypeIndicator component
 * Tests rendering of book type information in the whiteboard sidepanel
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BookTypeIndicator } from '@/components/whiteboard/BookTypeIndicator';

// Mock i18next
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => {
      const translations: Record<string, string> = {
        'bookType.types.childrens_book': 'Kinderbuch',
        'bookType.types.young_adult': 'Jugendbuch',
        'bookType.types.novel': 'Roman',
        'bookType.descriptions.childrens_book': 'Geschichten für Kinder',
        'bookType.descriptions.young_adult': 'Coming-of-Age Geschichten',
        'bookType.descriptions.novel': 'Komplexe Erzählungen',
        'whiteboard.bookType.notSelected': 'Kein Buchtyp gewählt',
        'whiteboard.bookType.notSelectedHint': 'Wähle einen Buchtyp im Book Creator',
      };
      return translations[key] || fallback || key;
    },
  }),
}));

describe('BookTypeIndicator', () => {
  describe('when no book type is selected', () => {
    it('should render empty state message', () => {
      render(<BookTypeIndicator bookType={null} />);

      expect(screen.getByText('Kein Buchtyp gewählt')).toBeInTheDocument();
      expect(screen.getByText('Wähle einen Buchtyp im Book Creator')).toBeInTheDocument();
    });

    it('should render empty state for undefined book type', () => {
      render(<BookTypeIndicator bookType={undefined} />);

      expect(screen.getByText('Kein Buchtyp gewählt')).toBeInTheDocument();
    });
  });

  describe('when book type is selected', () => {
    it('should render childrens_book type correctly', () => {
      render(<BookTypeIndicator bookType="childrens_book" />);

      expect(screen.getByText('Kinderbuch')).toBeInTheDocument();
    });

    it('should render young_adult type correctly', () => {
      render(<BookTypeIndicator bookType="young_adult" />);

      expect(screen.getByText('Jugendbuch')).toBeInTheDocument();
    });

    it('should render novel type correctly', () => {
      render(<BookTypeIndicator bookType="novel" />);

      expect(screen.getByText('Roman')).toBeInTheDocument();
    });
  });

  describe('language badge', () => {
    it('should display German language badge when bookLanguage is de', () => {
      render(<BookTypeIndicator bookType="novel" bookLanguage="de" />);

      expect(screen.getByText('de')).toBeInTheDocument();
    });

    it('should display English language badge when bookLanguage is en', () => {
      render(<BookTypeIndicator bookType="novel" bookLanguage="en" />);

      expect(screen.getByText('en')).toBeInTheDocument();
    });

    it('should not display language badge when bookLanguage is undefined', () => {
      render(<BookTypeIndicator bookType="novel" />);

      expect(screen.queryByText('de')).not.toBeInTheDocument();
      expect(screen.queryByText('en')).not.toBeInTheDocument();
    });
  });

  describe('styling and structure', () => {
    it('should apply custom className when provided', () => {
      const { container } = render(
        <BookTypeIndicator bookType="novel" className="custom-class" />
      );

      expect(container.firstChild).toHaveClass('custom-class');
    });

    it('should render container with padding', () => {
      const { container } = render(<BookTypeIndicator bookType="novel" />);

      expect(container.firstChild).toHaveClass('p-4');
    });
  });
});
