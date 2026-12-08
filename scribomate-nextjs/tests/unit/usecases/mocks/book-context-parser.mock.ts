/**
 * Mock for BookContextRequestParser
 *
 * Provides configurable mock for testing BookCreatorBaseUseCase
 * and related functionality.
 */

import { vi } from 'vitest';

/**
 * Mock extracted context data
 */
export interface MockExtractedContextData {
  userInstruction: string;
  bookContext: {
    genre?: string;
    setting?: string;
    characters?: string[];
    plot?: string;
    [key: string]: unknown;
  };
}

/**
 * Default mock extracted data
 */
export const DEFAULT_EXTRACTED_DATA: MockExtractedContextData = {
  userInstruction: 'Test user instruction',
  bookContext: {
    genre: 'Fantasy',
    setting: 'Medieval kingdom',
    characters: ['Hero', 'Villain'],
  },
};

/**
 * Default formatted book context
 */
export const DEFAULT_FORMATTED_CONTEXT = `
Genre: Fantasy
Setting: Medieval kingdom
Characters: Hero, Villain
`.trim();

/**
 * Create mock for extractContextData
 */
export function createExtractContextDataMock(
  customData?: Partial<MockExtractedContextData>
) {
  return vi.fn().mockReturnValue({
    ...DEFAULT_EXTRACTED_DATA,
    ...customData,
  });
}

/**
 * Create mock for formatBookContext
 */
export function createFormatBookContextMock(customOutput?: string) {
  return vi.fn().mockReturnValue(customOutput ?? DEFAULT_FORMATTED_CONTEXT);
}

/**
 * Create mock for parseRequestForUseCase (used by Section Creator)
 */
export function createParseRequestForUseCaseMock(customOutput?: string) {
  return vi.fn().mockReturnValue(customOutput ?? 'Parsed request context');
}

/**
 * Create mock for parseRequest (used by ScribomateBaseAIUseCase)
 */
export function createParseRequestMock(customOutput?: string) {
  return vi.fn().mockReturnValue(customOutput ?? 'Parsed request');
}

/**
 * Full mock object for BookContextRequestParser
 */
export const mockBookContextRequestParser = {
  extractContextData: createExtractContextDataMock(),
  formatBookContext: createFormatBookContextMock(),
  parseRequestForUseCase: createParseRequestForUseCaseMock(),
  parseRequest: createParseRequestMock(),
};

/**
 * Reset all mocks
 */
export function resetBookContextParserMocks() {
  vi.clearAllMocks();
}
