/**
 * Context Mock Helpers
 *
 * Provides mock context providers for testing hooks and components
 * that depend on WorldContext, SectionContext, and other app contexts.
 *
 * @since Entity Schema Refactoring
 */

import React, { ReactNode } from 'react';
import { vi } from 'vitest';
import type { World, Entity, EntityType, BookSection } from '@/types/ScribomateBookData';

/* ========== WorldContext Mock ========== */

export interface MockWorldContextValue {
  worlds: World[];
  currentWorld: World | null;
  isLoadingWorlds: boolean;
  worldError: string | null;
  entities: Entity[];
  isLoadingEntities: boolean;
  entityError: string | null;
  worldLore: null | Record<string, unknown>;
  loadWorlds: ReturnType<typeof vi.fn>;
  loadWorld: ReturnType<typeof vi.fn>;
  createWorld: ReturnType<typeof vi.fn>;
  updateWorld: ReturnType<typeof vi.fn>;
  deleteWorld: ReturnType<typeof vi.fn>;
  setCurrentWorld: ReturnType<typeof vi.fn>;
  loadEntities: ReturnType<typeof vi.fn>;
  loadEntitiesByType: ReturnType<typeof vi.fn>;
  createEntity: ReturnType<typeof vi.fn>;
  updateEntity: ReturnType<typeof vi.fn>;
  deleteEntity: ReturnType<typeof vi.fn>;
  getEntitiesByType: ReturnType<typeof vi.fn>;
  loadWorldLore: ReturnType<typeof vi.fn>;
}

export function createMockWorldContext(overrides: Partial<MockWorldContextValue> = {}): MockWorldContextValue {
  return {
    worlds: [],
    currentWorld: null,
    isLoadingWorlds: false,
    worldError: null,
    entities: [],
    isLoadingEntities: false,
    entityError: null,
    worldLore: null,
    loadWorlds: vi.fn().mockResolvedValue(undefined),
    loadWorld: vi.fn().mockResolvedValue(null),
    createWorld: vi.fn().mockResolvedValue({ id: 'mock-world-id', name: 'Mock World' }),
    updateWorld: vi.fn().mockResolvedValue({ id: 'mock-world-id', name: 'Updated World' }),
    deleteWorld: vi.fn().mockResolvedValue(undefined),
    setCurrentWorld: vi.fn(),
    loadEntities: vi.fn().mockResolvedValue(undefined),
    loadEntitiesByType: vi.fn().mockResolvedValue([]),
    createEntity: vi.fn().mockImplementation(async (worldId: string, type: EntityType, name: string) => ({
      id: 'mock-entity-id',
      worldId,
      entityType: type,
      name,
      data: {},
      tags: [],
      displayOrder: 0,
      isTemplate: false,
    })),
    updateEntity: vi.fn().mockResolvedValue({ id: 'mock-entity-id', name: 'Updated Entity' }),
    deleteEntity: vi.fn().mockResolvedValue(undefined),
    getEntitiesByType: vi.fn().mockImplementation((type: EntityType) => []),
    loadWorldLore: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

/* ========== SectionContext Mock ========== */

export interface MockSectionContextValue {
  sections: BookSection[];
  currentSection: BookSection | null;
  currentBookId: string | null;
  isLoadingSections: boolean;
  sectionError: string | null;
  isSaving: boolean;
  loadSections: ReturnType<typeof vi.fn>;
  loadSection: ReturnType<typeof vi.fn>;
  createSection: ReturnType<typeof vi.fn>;
  updateSection: ReturnType<typeof vi.fn>;
  deleteSection: ReturnType<typeof vi.fn>;
  reorderSections: ReturnType<typeof vi.fn>;
  setCurrentSection: ReturnType<typeof vi.fn>;
  setCurrentBookId: ReturnType<typeof vi.fn>;
  updatePipelineStep: ReturnType<typeof vi.fn>;
  addSuggestions: ReturnType<typeof vi.fn>;
  selectBeat: ReturnType<typeof vi.fn>;
  selectDraft: ReturnType<typeof vi.fn>;
  saveCritique: ReturnType<typeof vi.fn>;
  saveRewrite: ReturnType<typeof vi.fn>;
  saveSummary: ReturnType<typeof vi.fn>;
  finalizeSection: ReturnType<typeof vi.fn>;
  getSectionById: ReturnType<typeof vi.fn>;
  getSectionByOrder: ReturnType<typeof vi.fn>;
  refreshSections: ReturnType<typeof vi.fn>;
  // Legacy
  addSuggestion: ReturnType<typeof vi.fn>;
  togglePin: ReturnType<typeof vi.fn>;
}

export function createMockSectionContext(overrides: Partial<MockSectionContextValue> = {}): MockSectionContextValue {
  return {
    sections: [],
    currentSection: null,
    currentBookId: null,
    isLoadingSections: false,
    sectionError: null,
    isSaving: false,
    loadSections: vi.fn().mockResolvedValue(undefined),
    loadSection: vi.fn().mockResolvedValue(null),
    createSection: vi.fn().mockImplementation(async (bookId: string, name: string, description: string) => ({
      id: 'mock-section-id',
      bookId,
      name,
      description,
      sectionOrder: 1,
      status: 'draft' as const,
      currentStep: 'beats' as const,
      beats: [],
      selectedBeat: undefined,
      drafts: [],
      selectedDraft: undefined,
      critiqueCategories: [],
      rewrite: undefined,
      summary: undefined,
      suggestions: { beats: [], drafts: [], critiqueCategories: [] },
      pinnedItems: { beats: [], drafts: [], critiqueCategories: [] },
      wordCount: 0,
    })),
    updateSection: vi.fn().mockResolvedValue({ id: 'mock-section-id', name: 'Updated Section' }),
    deleteSection: vi.fn().mockResolvedValue(undefined),
    reorderSections: vi.fn().mockResolvedValue(undefined),
    setCurrentSection: vi.fn(),
    setCurrentBookId: vi.fn(),
    updatePipelineStep: vi.fn().mockResolvedValue(undefined),
    addSuggestions: vi.fn().mockResolvedValue(undefined),
    selectBeat: vi.fn().mockResolvedValue(undefined),
    selectDraft: vi.fn().mockResolvedValue(undefined),
    saveCritique: vi.fn().mockResolvedValue(undefined),
    saveRewrite: vi.fn().mockResolvedValue(undefined),
    saveSummary: vi.fn().mockResolvedValue(undefined),
    finalizeSection: vi.fn().mockResolvedValue(undefined),
    getSectionById: vi.fn().mockImplementation((id: string) => undefined),
    getSectionByOrder: vi.fn().mockImplementation((order: number) => undefined),
    refreshSections: vi.fn().mockResolvedValue(undefined),
    // Legacy
    addSuggestion: vi.fn().mockResolvedValue(undefined),
    togglePin: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

/* ========== ScribomateBookStorageContext Mock ========== */

export interface MockStorageData {
  book?: {
    worldId?: string;
    bookType?: string;
    title?: string;
  };
  entities?: Record<string, unknown[]>;
  ui?: Record<string, unknown>;
}

export interface MockStorageContextValue {
  data: MockStorageData | null;
  isLoading: boolean;
  error: string | null;
  updateData: ReturnType<typeof vi.fn>;
  getActiveBookId: ReturnType<typeof vi.fn>;
  resetData: ReturnType<typeof vi.fn>;
  syncFromServer: ReturnType<typeof vi.fn>;
  setActiveBook: ReturnType<typeof vi.fn>;
  isSyncing: boolean;
  lastSyncTime: string | null;
  /** Book ID that has been successfully synced - triggers re-renders when changed */
  syncedBookId: string | null;
}

export function createMockStorageContext(overrides: Partial<MockStorageContextValue> = {}): MockStorageContextValue {
  return {
    data: {
      book: {
        worldId: 'mock-world-id',
        bookType: 'novel',
        title: 'Mock Book',
      },
      entities: {},
      ui: {},
    },
    isLoading: false,
    error: null,
    updateData: vi.fn().mockResolvedValue(undefined),
    getActiveBookId: vi.fn().mockReturnValue('mock-book-id'),
    resetData: vi.fn().mockResolvedValue(undefined),
    syncFromServer: vi.fn().mockResolvedValue(undefined),
    setActiveBook: vi.fn().mockResolvedValue(undefined),
    isSyncing: false,
    lastSyncTime: null,
    syncedBookId: 'mock-book-id', // Default to mock-book-id for existing tests
    ...overrides,
  };
}

/* ========== Toast Context Mock ========== */

export interface MockToastContextValue {
  success: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
  info: ReturnType<typeof vi.fn>;
  warning: ReturnType<typeof vi.fn>;
  successWithQuota: ReturnType<typeof vi.fn>;
  showWithTitle: ReturnType<typeof vi.fn>;
  dismiss: ReturnType<typeof vi.fn>;
}

export function createMockToastContext(): MockToastContextValue {
  return {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    successWithQuota: vi.fn(),
    showWithTitle: vi.fn(),
    dismiss: vi.fn(),
  };
}

/* ========== i18n Mock ========== */

export function createMockTranslation() {
  return {
    t: vi.fn().mockImplementation((key: string, fallback?: string) => fallback || key),
    i18n: {
      language: 'en',
      changeLanguage: vi.fn(),
    },
  };
}

/* ========== Helper Types ========== */

export interface MockCharacter {
  _id?: string;
  name: string;
  description: string;
  appearance?: string;
  strengths?: string[];
  weaknesses?: string[];
  selfImage?: string;
  relationships?: Record<string, unknown>;
  specialty?: string;
}

export interface MockSection {
  _id?: string;
  name: string;
  description: string;
}

export function createMockCharacter(overrides: Partial<MockCharacter> = {}): MockCharacter {
  return {
    _id: 'char-' + Math.random().toString(36).substr(2, 9),
    name: 'Test Character',
    description: 'A test character',
    appearance: 'Tall and mysterious',
    strengths: ['Brave', 'Smart'],
    weaknesses: ['Stubborn'],
    ...overrides,
  };
}

export function createMockSection(overrides: Partial<MockSection> = {}): MockSection {
  return {
    _id: 'section-' + Math.random().toString(36).substr(2, 9),
    name: 'Test Section',
    description: 'A test section',
    ...overrides,
  };
}

export function createMockEntity(overrides: Partial<Entity> = {}): Entity {
  return {
    id: 'entity-' + Math.random().toString(36).substr(2, 9),
    worldId: 'mock-world-id',
    entityType: 'character',
    name: 'Test Entity',
    data: {},
    tags: [],
    displayOrder: 0,
    isTemplate: false,
    ...overrides,
  };
}

export function createMockBookSection(overrides: Partial<BookSection> = {}): BookSection {
  return {
    id: 'section-' + Math.random().toString(36).substr(2, 9),
    bookId: 'mock-book-id',
    name: 'Test Section',
    description: 'A test section',
    sectionOrder: 1,
    status: 'draft',
    currentStep: 'beats',
    beats: [],
    selectedBeat: undefined,
    drafts: [],
    selectedDraft: undefined,
    critiqueCategories: [],
    rewrite: undefined,
    summary: undefined,
    suggestions: { beats: [], drafts: [], critiqueCategories: [] },
    pinnedItems: { beats: [], drafts: [], critiqueCategories: [] },
    wordCount: 0,
    ...overrides,
  };
}
