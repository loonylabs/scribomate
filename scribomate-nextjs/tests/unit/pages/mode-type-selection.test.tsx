// @vitest-environment jsdom
/**
 * Unit tests for Mode Type Selection page
 * Tests book type selection and conditional Mira Cards availability
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// Mock modules before importing the component
const mockPush = vi.fn();
const mockBack = vi.fn();

// Hoisted state so individual tests can flip the admin flag
const userRoleMock = vi.hoisted(() => ({ isAdmin: true }));
// …and arrive with ?bookId=, the way Back returns to this page
const searchParamsMock = vi.hoisted(() => ({ value: '' }));

vi.mock('@/lib/hooks/useUserRole', () => ({
  useUserRole: () => ({
    role: userRoleMock.isAdmin ? 'admin' : 'user',
    isAdmin: userRoleMock.isAdmin,
    isModerator: false,
    isPrivileged: userRoleMock.isAdmin,
    isLoading: false,
    isAuthenticated: true,
  }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    forward: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => '/mode-type-selection',
  useSearchParams: () => new URLSearchParams(searchParamsMock.value),
}));

vi.mock('react-i18next', () => ({
  // Required by modules that pull in the i18n config; without it the whole
  // suite fails to load rather than failing a test.
  initReactI18next: { type: '3rdParty', init: () => {} },
  useTranslation: () => ({
    t: (key: string, fallback: string) => fallback,
    i18n: {
      language: 'en',
      changeLanguage: vi.fn(),
    },
  }),
}));

// Mock ScreenLayout to avoid nested component dependencies
vi.mock('@/components/layout/ScreenLayout', () => ({
  ScreenLayout: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="screen-layout">{children}</div>
  ),
}));

vi.mock('@/lib/contexts/ThemeContext', () => ({
  useTheme: () => ({
    mode: 'dark',
    isDarkMode: true,
    toggleTheme: vi.fn(),
    setTheme: vi.fn(),
  }),
}));

vi.mock('@/lib/hooks/useToast', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  }),
}));

// Mock BetaGuard to just render children (beta access is not under test here)
vi.mock('@/components/shared/BetaGuard', () => ({
  BetaGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/lib/hooks/judy', () => ({
  useFirstVisitTour: vi.fn(),
  useInactivityDetection: vi.fn(),
}));

const mockUpdateData = vi.fn();
const mockSetActiveBook = vi.fn().mockResolvedValue(undefined);
const mockSyncFromServer = vi.fn().mockResolvedValue(undefined);

vi.mock('@/lib/contexts/ScribomateBookStorageContext', () => ({
  useScribomateBookStorage: () => ({
    updateData: mockUpdateData,
    setActiveBook: mockSetActiveBook,
    syncFromServer: mockSyncFromServer,
  }),
}));

const mockCreateBook = vi.fn().mockResolvedValue({ id: 'test-book-id' });
const mockActivateBook = vi.fn().mockResolvedValue(undefined);
const mockFetchBook = vi.fn().mockResolvedValue({ id: 'test-book-id', book_data: { book: { bookType: 'childrens_book' } } });
const mockUpdateBook = vi.fn().mockResolvedValue(undefined);

vi.mock('@/lib/services/bookSync.service', () => ({
  BookSyncService: {
    createBook: (...args: any[]) => mockCreateBook(...args),
    activateBook: (...args: any[]) => mockActivateBook(...args),
    fetchBook: (...args: any[]) => mockFetchBook(...args),
    updateBook: (...args: any[]) => mockUpdateBook(...args),
  },
}));

// Import after mocks are set up
import ModeSelectionPage from '@/app/(app)/mode-type-selection/page';

describe('ModeSelectionPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    userRoleMock.isAdmin = true;
    searchParamsMock.value = '';
  });

  describe('Book Type Selector', () => {
    it('should render the book type selector', () => {
      render(<ModeSelectionPage />);

      // BookTypeSelector pills are rendered as buttons that include the
      // book-type key as fallback text (childrens_book / young_adult / novel).
      const buttons = screen.getAllByRole('button');
      const hasChildrensPill = buttons.some(btn => btn.textContent?.includes('childrens_book'));
      expect(hasChildrensPill).toBe(true);
    });

    it('should have Children\'s Book selected by default', () => {
      render(<ModeSelectionPage />);

      // The warm-variant BookTypeSelector fills the active pill with violet-ink.
      const buttons = screen.getAllByRole('button');
      const childrensButton = buttons.find(btn => btn.textContent?.includes('childrens_book'));

      expect(childrensButton).toBeDefined();
      expect(childrensButton?.className).toContain('bg-violet-ink');
    });

    it('should render all three book type options', () => {
      render(<ModeSelectionPage />);

      // Our mock returns the key as fallback, so we check for the key text
      const buttons = screen.getAllByRole('button');
      const bookTypeTexts = ['childrens_book', 'young_adult', 'novel'];

      bookTypeTexts.forEach(type => {
        const found = buttons.some(btn => btn.textContent?.includes(type));
        expect(found).toBe(true);
      });
    });
  });

  describe('Mode Cards', () => {
    it('should render all three mode cards', () => {
      render(<ModeSelectionPage />);

      expect(screen.getByText('Mira Cards')).toBeInTheDocument();
      expect(screen.getByText('Whiteboard')).toBeInTheDocument();
      expect(screen.getByText('Book Wizard')).toBeInTheDocument();
    });

    it('should render the page header dek', () => {
      render(<ModeSelectionPage />);

      // The Authors-Workspace header replaces the old "modeLabel" with a dek.
      expect(
        screen.getByText(/Zwei Wege.*schnelle Geschichte.*Brainstorming/),
      ).toBeInTheDocument();
    });
  });

  describe('Mira Cards Conditional Availability', () => {
    it('should have Mira Cards enabled when Children\'s Book is selected (default)', () => {
      render(<ModeSelectionPage />);

      const miraCardsCard = screen.getByText('Mira Cards').closest('button');
      expect(miraCardsCard).not.toBeDisabled();
    });

    it('should disable Mira Cards when Novel is selected', async () => {
      render(<ModeSelectionPage />);

      // Find and click the Novel button
      const buttons = screen.getAllByRole('button');
      const novelButton = buttons.find(btn => btn.textContent?.includes('novel'));
      expect(novelButton).toBeDefined();

      fireEvent.click(novelButton!);

      await waitFor(() => {
        const miraCardsCard = screen.getByText('Mira Cards').closest('button');
        expect(miraCardsCard).toBeDisabled();
      });
    });

    it('should disable Mira Cards when Young Adult is selected', async () => {
      render(<ModeSelectionPage />);

      const buttons = screen.getAllByRole('button');
      const youngAdultButton = buttons.find(btn => btn.textContent?.includes('young_adult'));
      expect(youngAdultButton).toBeDefined();

      fireEvent.click(youngAdultButton!);

      await waitFor(() => {
        const miraCardsCard = screen.getByText('Mira Cards').closest('button');
        expect(miraCardsCard).toBeDisabled();
      });
    });

    it('should re-enable Mira Cards when switching back to Children\'s Book', async () => {
      render(<ModeSelectionPage />);

      // First select Novel
      const buttons = screen.getAllByRole('button');
      const novelButton = buttons.find(btn => btn.textContent?.includes('novel'));
      fireEvent.click(novelButton!);

      await waitFor(() => {
        const miraCardsCard = screen.getByText('Mira Cards').closest('button');
        expect(miraCardsCard).toBeDisabled();
      });

      // Now switch back to Children's Book
      const childrensButton = buttons.find(btn => btn.textContent?.includes('childrens_book'));
      fireEvent.click(childrensButton!);

      await waitFor(() => {
        const miraCardsCard = screen.getByText('Mira Cards').closest('button');
        expect(miraCardsCard).not.toBeDisabled();
      });
    });

    it('should show tooltip text when Mira Cards is disabled', async () => {
      render(<ModeSelectionPage />);

      // Select Novel to disable Mira Cards
      const buttons = screen.getAllByRole('button');
      const novelButton = buttons.find(btn => btn.textContent?.includes('novel'));
      fireEvent.click(novelButton!);

      await waitFor(() => {
        // The tooltip text should be in the DOM (hidden by CSS until hover)
        expect(screen.getByText('Mira Cards ist nur für Kinderbücher verfügbar')).toBeInTheDocument();
      });
    });

    it('should NOT show tooltip when Mira Cards is enabled', () => {
      render(<ModeSelectionPage />);

      // With Children's Book selected (default), tooltip should not be present
      expect(screen.queryByText('Mira Cards ist nur für Kinderbücher verfügbar')).not.toBeInTheDocument();
    });
  });

  describe('Other Modes Always Available', () => {
    it('should keep Whiteboard enabled for all book types', async () => {
      render(<ModeSelectionPage />);

      const bookTypes = ['novel', 'young_adult'];

      for (const bookType of bookTypes) {
        const buttons = screen.getAllByRole('button');
        const button = buttons.find(btn => btn.textContent?.includes(bookType));
        fireEvent.click(button!);

        await waitFor(() => {
          const whiteboardCard = screen.getByText('Whiteboard').closest('button');
          expect(whiteboardCard).not.toBeDisabled();
        });
      }
    });

    it('should keep Book Wizard enabled for all book types', async () => {
      render(<ModeSelectionPage />);

      const bookTypes = ['novel', 'young_adult'];

      for (const bookType of bookTypes) {
        const buttons = screen.getAllByRole('button');
        const button = buttons.find(btn => btn.textContent?.includes(bookType));
        fireEvent.click(button!);

        await waitFor(() => {
          const bookWizardCard = screen.getByText('Book Wizard').closest('button');
          expect(bookWizardCard).not.toBeDisabled();
        });
      }
    });
  });

  describe('Book Creation', () => {
    it('should pass selected book type when creating book via Whiteboard', async () => {
      render(<ModeSelectionPage />);

      // Select Novel
      const buttons = screen.getAllByRole('button');
      const novelButton = buttons.find(btn => btn.textContent?.includes('novel'));
      fireEvent.click(novelButton!);

      // Click Whiteboard
      const whiteboardCard = screen.getByText('Whiteboard').closest('button');
      fireEvent.click(whiteboardCard!);

      await waitFor(() => {
        expect(mockCreateBook).toHaveBeenCalledWith(
          expect.stringContaining('New Book'),
          expect.objectContaining({
            book: expect.objectContaining({
              bookType: 'novel',
              creationMode: 'whiteboard',
            }),
          }),
          {}
        );
      });
    });

    it('should pass selected book type when creating book via Book Wizard', async () => {
      render(<ModeSelectionPage />);

      // Select Young Adult
      const buttons = screen.getAllByRole('button');
      const youngAdultButton = buttons.find(btn => btn.textContent?.includes('young_adult'));
      fireEvent.click(youngAdultButton!);

      // Click Book Wizard
      const bookWizardCard = screen.getByText('Book Wizard').closest('button');
      fireEvent.click(bookWizardCard!);

      await waitFor(() => {
        expect(mockCreateBook).toHaveBeenCalledWith(
          expect.stringContaining('New Book'),
          expect.objectContaining({
            book: expect.objectContaining({
              bookType: 'young_adult',
              creationMode: 'book-creator',
            }),
          }),
          {}
        );
      });
    });

    it('should use childrens_book (default) when creating book via Mira Cards', async () => {
      render(<ModeSelectionPage />);

      // Click Mira Cards (Children's Book is already selected)
      const miraCardsCard = screen.getByText('Mira Cards').closest('button');
      fireEvent.click(miraCardsCard!);

      await waitFor(() => {
        expect(mockCreateBook).toHaveBeenCalledWith(
          expect.stringContaining('New Book'),
          expect.objectContaining({
            book: expect.objectContaining({
              bookType: 'childrens_book',
              // The route token is 'mira-cards' (URL plural) but mode-type-selection
              // maps it to the canonical 'mira' before writing book_data.book.creationMode
              // — see src/app/(app)/mode-type-selection/page.tsx.
              creationMode: 'mira',
            }),
          }),
          {}
        );
      });
    });

    it('should navigate to correct route after book creation', async () => {
      render(<ModeSelectionPage />);

      const miraCardsCard = screen.getByText('Mira Cards').closest('button');
      fireEvent.click(miraCardsCard!);

      // Mira Cards books land on the Mira hub; the user picks Tonight or
      // Builder from there.
      await waitFor(() => {
        expect(mockPush).toHaveBeenCalledWith('/mira-cards?bookId=test-book-id');
      });
    });
  });

  // Regression: whiteboard → browser Back → switch the pill to "Roman"
  // ("novel") → whiteboard again created a SECOND empty "New Book". Back
  // returned to /mode-type-selection without ?bookId, so the page could not
  // know a book already existed.
  describe('Back after creating a book', () => {
    it('rewrites this history entry to carry the new bookId before leaving', async () => {
      const replaceState = vi.spyOn(window.history, 'replaceState');
      render(<ModeSelectionPage />);

      fireEvent.click(screen.getByText('Whiteboard').closest('button')!);

      await waitFor(() => {
        expect(mockPush).toHaveBeenCalledWith('/whiteboard?bookId=test-book-id');
      });
      const rewrite = replaceState.mock.calls.findIndex(
        ([, , url]) => url === '/mode-type-selection?bookId=test-book-id'
      );
      expect(rewrite).toBeGreaterThanOrEqual(0);
      // Before the push — otherwise the rewrite would hit the whiteboard's entry.
      expect(replaceState.mock.invocationCallOrder[rewrite]).toBeLessThan(mockPush.mock.invocationCallOrder[0]);
      replaceState.mockRestore();
    });

    it('updates the book it came back to instead of creating another', async () => {
      searchParamsMock.value = 'bookId=test-book-id';
      render(<ModeSelectionPage />);

      fireEvent.click(screen.getAllByRole('button').find((b) => b.textContent?.includes('novel'))!);
      fireEvent.click(screen.getByText('Whiteboard').closest('button')!);

      await waitFor(() => {
        expect(mockPush).toHaveBeenCalledWith('/whiteboard?bookId=test-book-id');
      });
      expect(mockCreateBook).not.toHaveBeenCalled();
      expect(mockUpdateBook).toHaveBeenCalledWith(
        'test-book-id',
        expect.objectContaining({
          bookData: expect.objectContaining({ book: expect.objectContaining({ bookType: 'novel' }) }),
        })
      );
    });
  });

  describe('Page Header', () => {
    it('should render the page title', () => {
      render(<ModeSelectionPage />);

      // Authors-Workspace headline is split into "Wähle deinen" + italic accent "Ausgangspunkt."
      // ("Choose your starting point.")
      expect(screen.getByText('Wähle deinen', { exact: false })).toBeInTheDocument();
      expect(screen.getByText('Ausgangspunkt.')).toBeInTheDocument();
    });
  });

  describe('Admin-Only Mode Visibility', () => {
    beforeEach(() => {
      userRoleMock.isAdmin = false;
    });

    it('hides Book Wizard for non-admin users', () => {
      render(<ModeSelectionPage />);

      expect(screen.queryByText('Book Wizard')).not.toBeInTheDocument();
    });

    it('hides Auto Pilot for non-admin users', () => {
      render(<ModeSelectionPage />);

      expect(screen.queryByText('Auto Pilot')).not.toBeInTheDocument();
    });

    it('still shows Mira Cards and Whiteboard for non-admin users', () => {
      render(<ModeSelectionPage />);

      expect(screen.getByText('Mira Cards')).toBeInTheDocument();
      expect(screen.getByText('Whiteboard')).toBeInTheDocument();
    });
  });
});
