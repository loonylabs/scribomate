// @vitest-environment jsdom
/**
 * useSectionCreator Hook Tests
 *
 * Tests the section creator hook's data synchronization behavior,
 * specifically the fix for the race condition where currentSection
 * was not being set when sections loaded after selectedSectionId
 * was already stored.
 *
 * Bug: When re-entering Section Creator with a specific step active
 * (e.g., 'critique'), data was not displayed until the user switched
 * to a different step and back.
 *
 * Root cause: Race condition between async section loading and
 * currentSection synchronization.
 *
 * Fix: Added useEffect to auto-sync currentSection when sections load
 * and selectedSectionId already exists in storage.
 *
 * @since Fix for NO DATA WHEN ENTERING SECTION CREATOR bug
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import {
  createMockSectionContext,
  createMockStorageContext,
  createMockBookSection,
  MockSectionContextValue,
  MockStorageContextValue,
} from '../mocks/contexts';

// Mock all dependencies
vi.mock('@/lib/contexts/SectionContext', () => ({
  useSection: vi.fn(),
}));

vi.mock('@/lib/contexts/ScribomateBookStorageContext', () => ({
  useScribomateBookStorage: vi.fn(),
}));

// Import the hook and mocked modules
import { useSectionCreator } from '@/lib/hooks/sectionCreator/useSectionCreator';
import { useSection } from '@/lib/contexts/SectionContext';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';

describe('useSectionCreator', () => {
  let mockSectionContext: MockSectionContextValue;
  let mockStorageContext: MockStorageContextValue;

  beforeEach(() => {
    vi.clearAllMocks();

    // Create fresh mocks for each test
    mockSectionContext = createMockSectionContext();
    mockStorageContext = createMockStorageContext();

    // Set up the mocks
    vi.mocked(useSection).mockReturnValue(mockSectionContext as never);
    vi.mocked(useScribomateBookStorage).mockReturnValue(mockStorageContext as never);
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('initialization', () => {
    it('returns expected properties', () => {
      const { result } = renderHook(() => useSectionCreator());

      expect(result.current).toHaveProperty('selectedSectionId');
      expect(result.current).toHaveProperty('selectedSection');
      expect(result.current).toHaveProperty('selectSection');
      expect(result.current).toHaveProperty('sections');
      expect(result.current).toHaveProperty('getCurrentBeat');
      expect(result.current).toHaveProperty('getCurrentDraft');
      expect(result.current).toHaveProperty('getCurrentCritiqueCategories');
    });

    it('calls loadSections when syncedBookId is available', () => {
      renderHook(() => useSectionCreator());

      expect(mockSectionContext.loadSections).toHaveBeenCalledWith('mock-book-id');
    });

    /**
     * CRITICAL TEST: F5 Page Reload scenario
     *
     * This test verifies the fix for the bug where sections were not loaded
     * after an F5 page refresh. The issue was that getActiveBookId() returns
     * a ref value which doesn't trigger React re-renders when changed.
     *
     * Fix: useSectionCreator now uses syncedBookId (React state) instead of
     * getActiveBookId() (ref callback) as the dependency for loading sections.
     */
    it('loads sections when syncedBookId changes from null to a value (F5 reload scenario)', async () => {
      // Simulate F5 reload: syncedBookId starts as null
      mockStorageContext.syncedBookId = null;
      vi.mocked(useScribomateBookStorage).mockReturnValue(mockStorageContext as never);

      const { rerender } = renderHook(() => useSectionCreator());

      // loadSections should NOT be called when syncedBookId is null
      expect(mockSectionContext.loadSections).not.toHaveBeenCalled();

      // Simulate syncFromServer completing: syncedBookId is now set
      mockStorageContext.syncedBookId = 'book-after-sync';
      vi.mocked(useScribomateBookStorage).mockReturnValue(mockStorageContext as never);

      // Trigger rerender
      rerender();

      // Now loadSections SHOULD be called with the new bookId
      await waitFor(() => {
        expect(mockSectionContext.loadSections).toHaveBeenCalledWith('book-after-sync');
      });
    });

    it('does not reload sections if syncedBookId is the same on rerender', () => {
      // Render hook with syncedBookId set
      const { rerender } = renderHook(() => useSectionCreator());

      // First render should call loadSections
      expect(mockSectionContext.loadSections).toHaveBeenCalledTimes(1);
      expect(mockSectionContext.loadSections).toHaveBeenCalledWith('mock-book-id');

      // Clear mock to check for additional calls
      mockSectionContext.loadSections.mockClear();

      // Re-render the SAME hook instance with unchanged syncedBookId
      rerender();

      // loadSections should NOT be called again because syncedBookId hasn't changed
      // and loadedBookIdRef already tracks that we've loaded this bookId
      expect(mockSectionContext.loadSections).not.toHaveBeenCalled();
    });
  });

  /**
   * CRITICAL TEST: Auto-sync currentSection fix
   *
   * This test verifies the fix for the bug where data was not displayed
   * when re-entering the Section Creator with a step already active.
   */
  describe('auto-sync currentSection when sections load', () => {
    it('should set currentSection when sections load and selectedSectionId exists', async () => {
      // Setup: User has a selectedSectionId stored in JSONB
      const storedSectionId = 'section-123';
      const mockSection = createMockBookSection({
        id: storedSectionId,
        name: 'Chapter 1',
        currentStep: 'critique',
        critiqueCategories: [{ id: 'cat-1', categoryLabel: 'Style', findings: [] }] as any,
      });

      // Storage context returns the stored selectedSectionId
      mockStorageContext.data = {
        book: { worldId: 'mock-world-id' },
        ui: {
          selectedSectionId: storedSectionId,
          sectionCreator: {
            currentStep: 'critique',
          },
        },
      };

      // Section context starts with no currentSection
      mockSectionContext.currentSection = null;
      mockSectionContext.sections = [];

      vi.mocked(useScribomateBookStorage).mockReturnValue(mockStorageContext as never);
      vi.mocked(useSection).mockReturnValue(mockSectionContext as never);

      const { result, rerender } = renderHook(() => useSectionCreator());

      // Initially, no section should be selected
      expect(result.current.selectedSection).toBeUndefined();

      // Simulate sections loading from database
      mockSectionContext.sections = [mockSection];
      vi.mocked(useSection).mockReturnValue(mockSectionContext as never);

      // Trigger rerender to process the effect
      rerender();

      // Wait for the auto-sync effect to run
      await waitFor(() => {
        expect(mockSectionContext.setCurrentSection).toHaveBeenCalledWith(mockSection);
      });
    });

    it('should NOT call setCurrentSection if currentSection is already set', async () => {
      const mockSection = createMockBookSection({
        id: 'section-123',
        name: 'Chapter 1',
      });

      mockStorageContext.data = {
        book: { worldId: 'mock-world-id' },
        ui: {
          selectedSectionId: 'section-123',
        },
      };

      // currentSection is ALREADY set
      mockSectionContext.currentSection = mockSection;
      mockSectionContext.sections = [mockSection];

      vi.mocked(useScribomateBookStorage).mockReturnValue(mockStorageContext as never);
      vi.mocked(useSection).mockReturnValue(mockSectionContext as never);

      renderHook(() => useSectionCreator());

      // setCurrentSection should NOT be called because it's already set
      expect(mockSectionContext.setCurrentSection).not.toHaveBeenCalled();
    });

    it('should NOT call setCurrentSection if no selectedSectionId is stored', async () => {
      const mockSection = createMockBookSection({
        id: 'section-123',
        name: 'Chapter 1',
      });

      // No selectedSectionId in storage
      mockStorageContext.data = {
        book: { worldId: 'mock-world-id' },
        ui: {},
      };

      mockSectionContext.currentSection = null;
      mockSectionContext.sections = [mockSection];

      vi.mocked(useScribomateBookStorage).mockReturnValue(mockStorageContext as never);
      vi.mocked(useSection).mockReturnValue(mockSectionContext as never);

      renderHook(() => useSectionCreator());

      // setCurrentSection should NOT be called because there's no stored ID
      expect(mockSectionContext.setCurrentSection).not.toHaveBeenCalled();
    });

    it('should NOT call setCurrentSection if sections array is empty', async () => {
      mockStorageContext.data = {
        book: { worldId: 'mock-world-id' },
        ui: {
          selectedSectionId: 'section-123',
        },
      };

      mockSectionContext.currentSection = null;
      mockSectionContext.sections = []; // Empty sections

      vi.mocked(useScribomateBookStorage).mockReturnValue(mockStorageContext as never);
      vi.mocked(useSection).mockReturnValue(mockSectionContext as never);

      renderHook(() => useSectionCreator());

      // setCurrentSection should NOT be called because sections haven't loaded
      expect(mockSectionContext.setCurrentSection).not.toHaveBeenCalled();
    });

    it('should handle the case where stored sectionId does not exist in loaded sections', async () => {
      const mockSection = createMockBookSection({
        id: 'different-section-456',
        name: 'Chapter 1',
      });

      // Storage has a sectionId that doesn't exist in loaded sections
      mockStorageContext.data = {
        book: { worldId: 'mock-world-id' },
        ui: {
          selectedSectionId: 'non-existent-section-999',
        },
      };

      mockSectionContext.currentSection = null;
      mockSectionContext.sections = [mockSection];

      vi.mocked(useScribomateBookStorage).mockReturnValue(mockStorageContext as never);
      vi.mocked(useSection).mockReturnValue(mockSectionContext as never);

      renderHook(() => useSectionCreator());

      // setCurrentSection should NOT be called because the ID doesn't match
      expect(mockSectionContext.setCurrentSection).not.toHaveBeenCalled();
    });
  });

  describe('working directory accessors', () => {
    it('getCurrentCritiqueCategories returns currentSection critiqueCategories', () => {
      const mockCategories = [
        { id: 'cat-1', categoryLabel: 'Style', findings: [] },
        { id: 'cat-2', categoryLabel: 'Pacing', findings: [] },
      ] as any;

      const mockSection = createMockBookSection({
        id: 'section-123',
        critiqueCategories: mockCategories,
      });

      mockSectionContext.currentSection = mockSection;
      vi.mocked(useSection).mockReturnValue(mockSectionContext as never);

      const { result } = renderHook(() => useSectionCreator());

      expect(result.current.getCurrentCritiqueCategories()).toEqual(mockCategories);
    });

    it('getCurrentBeat returns currentSection selectedBeat', () => {
      const mockBeat = {
        id: 'beat-1',
        title: 'Opening Scene',
        description: 'Test description',
        beat: { goal: 'Introduce protagonist' },
      } as any;

      const mockSection = createMockBookSection({
        id: 'section-123',
        selectedBeat: mockBeat,
      });

      mockSectionContext.currentSection = mockSection;
      vi.mocked(useSection).mockReturnValue(mockSectionContext as never);

      const { result } = renderHook(() => useSectionCreator());

      expect(result.current.getCurrentBeat()).toEqual(mockBeat);
    });

    it('getCurrentDraft returns currentSection selectedDraft', () => {
      const mockDraft = {
        id: 'draft-1',
        title: 'First Draft',
        content: 'Once upon a time...',
        approach: 'narrative',
        generatedAt: new Date().toISOString(),
      } as any;

      const mockSection = createMockBookSection({
        id: 'section-123',
        selectedDraft: mockDraft,
      });

      mockSectionContext.currentSection = mockSection;
      vi.mocked(useSection).mockReturnValue(mockSectionContext as never);

      const { result } = renderHook(() => useSectionCreator());

      expect(result.current.getCurrentDraft()).toEqual(mockDraft);
    });
  });

  describe('selectSection', () => {
    it('calls setCurrentSection when section is found', async () => {
      const mockSection = createMockBookSection({
        id: 'section-123',
        name: 'Chapter 1',
        currentStep: 'drafts',
      });

      mockSectionContext.sections = [mockSection];
      mockSectionContext.getSectionById.mockReturnValue(mockSection);
      vi.mocked(useSection).mockReturnValue(mockSectionContext as never);

      const { result } = renderHook(() => useSectionCreator());

      await act(async () => {
        await result.current.selectSection('section-123');
      });

      expect(mockSectionContext.setCurrentSection).toHaveBeenCalledWith(mockSection);
      expect(mockStorageContext.updateData).toHaveBeenCalled();
    });
  });

  describe('removeBeat', () => {
    it('clears beat and cascades to all downstream data using null values', async () => {
      const mockSection = createMockBookSection({
        id: 'section-123',
        name: 'Chapter 1',
        currentStep: 'drafts',
        selectedBeat: { id: 'beat-1', title: 'Test Beat', description: 'Test description', beat: { id: 'beat-inner-1', goal: 'Test goal', conflict: 'Test conflict', turn: 'Test turn', contentBullets: ['bullet1'] } },
        selectedDraft: { id: 'draft-1', title: 'Test Draft', content: 'Test draft', approach: 'narrative', generatedAt: new Date().toISOString() },
        critiqueCategories: [{ id: 'cat-1', category: 'wordVariety', categoryLabel: 'Word Variety', score: 8, issues: [], examples: [], explanation: 'Good', suggestions: [], analyzedAt: new Date().toISOString() }],
        rewrite: { id: 'rewrite-1', title: 'Rewrite', content: 'Test rewrite', approach: 'narrative', generatedAt: new Date().toISOString() },
        summary: { sectionId: 'summary-1', sectionName: 'Test summary', hasData: true, pageTitle: 'Title' },
        suggestions: { beats: [], drafts: [{ id: 'd-1', title: 'Draft Suggestion', content: 'draft suggestion', approach: 'narrative', generatedAt: new Date().toISOString() }], critiqueCategories: [] },
      });

      mockSectionContext.currentSection = mockSection;
      vi.mocked(useSection).mockReturnValue(mockSectionContext as never);

      const { result } = renderHook(() => useSectionCreator());

      await act(async () => {
        await result.current.removeBeat();
      });

      // Verify updateSection was called with null values (not undefined)
      // This is critical because undefined is stripped by JSON.stringify
      expect(mockSectionContext.updateSection).toHaveBeenCalledWith('section-123', {
        selectedBeat: null,
        selectedDraft: null,
        critiqueCategories: [],
        rewrite: null,
        summary: null,
        suggestions: {
          beats: [],
          drafts: [],
          critiqueCategories: [],
        },
        currentStep: 'beats',
      });
    });

    it('logs warning when no current section', async () => {
      mockSectionContext.currentSection = null;
      vi.mocked(useSection).mockReturnValue(mockSectionContext as never);

      const { result } = renderHook(() => useSectionCreator());

      await act(async () => {
        await result.current.removeBeat();
      });

      expect(mockSectionContext.updateSection).not.toHaveBeenCalled();
    });
  });

  describe('removeDraft', () => {
    it('clears draft and cascades to critique, rewrite, summary using null values', async () => {
      const mockSection = createMockBookSection({
        id: 'section-123',
        name: 'Chapter 1',
        currentStep: 'rewrite',
        selectedBeat: { id: 'beat-1', title: 'Test Beat', description: 'Test description', beat: { id: 'beat-inner-1', goal: 'Test goal', conflict: 'Test conflict', turn: 'Test turn', contentBullets: ['bullet1'] } },
        selectedDraft: { id: 'draft-1', title: 'Test Draft', content: 'Test draft', approach: 'narrative', generatedAt: new Date().toISOString() },
        critiqueCategories: [{ id: 'cat-1', category: 'wordVariety', categoryLabel: 'Word Variety', score: 8, issues: [], examples: [], explanation: 'Good', suggestions: [], analyzedAt: new Date().toISOString() }],
        rewrite: { id: 'rewrite-1', title: 'Rewrite', content: 'Test rewrite', approach: 'narrative', generatedAt: new Date().toISOString() },
        summary: { sectionId: 'summary-1', sectionName: 'Test summary', hasData: true, pageTitle: 'Title' },
        suggestions: { beats: [], drafts: [], critiqueCategories: [{ id: 'cc-1', category: 'sentenceStructure', categoryLabel: 'Sentence Structure', score: 7, issues: [], examples: [], explanation: 'OK', suggestions: [], analyzedAt: new Date().toISOString() }] },
      });

      mockSectionContext.currentSection = mockSection;
      vi.mocked(useSection).mockReturnValue(mockSectionContext as never);

      const { result } = renderHook(() => useSectionCreator());

      await act(async () => {
        await result.current.removeDraft();
      });

      // Verify cascade delete preserves beat but clears downstream
      expect(mockSectionContext.updateSection).toHaveBeenCalledWith('section-123', {
        selectedDraft: null,
        critiqueCategories: [],
        rewrite: null,
        summary: null,
        suggestions: {
          beats: [],
          drafts: [],
          critiqueCategories: [],
        },
        currentStep: 'drafts',
      });
    });
  });

  describe('removeRewrite', () => {
    it('clears rewrite and summary using null values', async () => {
      const mockSection = createMockBookSection({
        id: 'section-123',
        name: 'Chapter 1',
        currentStep: 'summary',
        selectedBeat: { id: 'beat-1', title: 'Test Beat', description: 'Test description', beat: { id: 'beat-inner-1', goal: 'Test goal', conflict: 'Test conflict', turn: 'Test turn', contentBullets: ['bullet1'] } },
        selectedDraft: { id: 'draft-1', title: 'Test Draft', content: 'Test draft', approach: 'narrative', generatedAt: new Date().toISOString() },
        critiqueCategories: [{ id: 'cat-1', category: 'wordVariety', categoryLabel: 'Word Variety', score: 8, issues: [], examples: [], explanation: 'Good', suggestions: [], analyzedAt: new Date().toISOString() }],
        rewrite: { id: 'rewrite-1', title: 'Rewrite', content: 'Test rewrite', approach: 'narrative', generatedAt: new Date().toISOString() },
        summary: { sectionId: 'summary-1', sectionName: 'Test summary', hasData: true, pageTitle: 'Title' },
      });

      mockSectionContext.currentSection = mockSection;
      vi.mocked(useSection).mockReturnValue(mockSectionContext as never);

      const { result } = renderHook(() => useSectionCreator());

      await act(async () => {
        await result.current.removeRewrite();
      });

      // Verify cascade delete preserves beat, draft, critique but clears rewrite and summary
      expect(mockSectionContext.updateSection).toHaveBeenCalledWith('section-123', {
        rewrite: null,
        summary: null,
        currentStep: 'rewrite',
      });
    });
  });
});
