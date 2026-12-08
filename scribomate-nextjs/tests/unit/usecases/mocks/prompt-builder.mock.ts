/**
 * Mock for PromptBuilderService
 *
 * Provides configurable mock for testing EntityCreatorBaseUseCase
 * and its subclasses.
 */

import { vi } from 'vitest';

/**
 * Mock return value for buildPrompt
 */
export interface MockBuildPromptResult {
  systemMessage: string;
  userMessage: string;
}

/**
 * Default mock return values
 */
export const DEFAULT_SYSTEM_MESSAGE = 'Mock system message for testing';
export const DEFAULT_USER_MESSAGE_TEMPLATE = 'Mock template: __USER_INPUT__';

/**
 * Create a mock for PromptBuilderService.buildPrompt
 *
 * @param customResponse - Optional custom response
 * @returns Mock function
 */
export function createBuildPromptMock(
  customResponse?: Partial<MockBuildPromptResult>
) {
  return vi.fn().mockReturnValue({
    systemMessage: customResponse?.systemMessage ?? DEFAULT_SYSTEM_MESSAGE,
    userMessage: customResponse?.userMessage ?? DEFAULT_USER_MESSAGE_TEMPLATE,
  });
}

/**
 * Create a mock that throws an error
 */
export function createBuildPromptErrorMock(errorMessage: string = 'Mock error') {
  return vi.fn().mockImplementation(() => {
    throw new Error(errorMessage);
  });
}

/**
 * Setup the PromptBuilderService mock
 *
 * Usage in test:
 * ```typescript
 * vi.mock('@/lib/ai/services/prompt-builder.service', () => ({
 *   PromptBuilderService: {
 *     buildPrompt: createBuildPromptMock(),
 *   },
 * }));
 * ```
 */
export const mockPromptBuilderService = {
  buildPrompt: createBuildPromptMock(),
};

/**
 * Reset all mocks to default state
 */
export function resetPromptBuilderMocks() {
  vi.clearAllMocks();
}
