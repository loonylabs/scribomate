/**
 * AI Caller Utility
 *
 * Simplified AI caller using the ScribomateBaseAIUseCase pattern.
 * This provides a simple interface for making AI calls without creating
 * full use case classes.
 */

import {
  ScribomateBaseAIUseCase,
  BaseAIRequest,
} from '@/usecases/ai-usecases/base/scribomate-base-ai.usecase';
import type { BaseAIResult } from '@loonylabs/llm-middleware';
import { logger } from '@/lib/logging';

export interface CallAIOptions {
  messages: Array<{
    role: 'system' | 'user' | 'assistant';
    content: string;
  }>;
  model: string;
  maxTokens?: number;
  temperature?: number;
  responseFormat?: 'text' | 'json';
}

export interface CallAIResult {
  text: string;
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  model: string;
  provider?: string;
}

interface SimpleAIResult extends BaseAIResult {
  generatedContent: string;
  model: string;
  usedPrompt: string;
  inputTokens?: number;
  outputTokens?: number;
}

/**
 * Simple AI Use Case for direct calls
 * Configured to return plain text (no JSON parsing)
 */
class SimpleAIUseCase extends ScribomateBaseAIUseCase<
  string,
  BaseAIRequest<string>,
  SimpleAIResult
> {
  private _systemMessage: string;

  constructor(systemMessage: string) {
    super();
    this._systemMessage = systemMessage;
  }

  protected get systemMessage(): string {
    return this._systemMessage;
  }

  protected getUserTemplate(): (formattedPrompt: string) => string {
    return (prompt: string) => prompt;
  }

  /**
   * Override response processing to skip JSON validation/cleaning.
   * The AI Assistant returns plain text, not JSON.
   */
  protected getResponseProcessingOptions() {
    return {
      extractThinkTags: true,
      extractMarkdown: false,  // Keep markdown in response
      validateJson: false,     // Skip JSON validation
      cleanJson: false,        // Skip JSON cleaning
    };
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string
  ): SimpleAIResult {
    return {
      generatedContent: content,
      model: 'default',
      usedPrompt,
    };
  }
}

/**
 * Make a direct AI call
 */
export async function callAI(options: CallAIOptions): Promise<CallAIResult> {
  const {
    messages,
    model,
    temperature,
  } = options;

  // Extract system and user messages
  const systemMessages = messages.filter(m => m.role === 'system');
  const userMessages = messages.filter(m => m.role === 'user');

  const systemMessage = systemMessages.map(m => m.content).join('\n\n') || 'You are a helpful assistant.';
  const userMessage = userMessages.map(m => m.content).join('\n\n');

  if (!userMessage) {
    throw new Error('At least one user message is required');
  }

  try {
    // Create and execute use case
    const useCase = new SimpleAIUseCase(systemMessage);

    const request: BaseAIRequest<string> = {
      prompt: userMessage,
      model,
      temperature,
    };

    const result = await useCase.execute(request);

    return {
      text: result.generatedContent,
      inputTokens: (result as any).inputTokens,
      outputTokens: (result as any).outputTokens,
      reasoningTokens: (result as any).reasoningTokens,
      model: result.model,
      provider: (result as any).provider,
    };
  } catch (error) {
    logger.error('[callAI] AI call failed', {
      context: 'ai-caller',
      metadata: { error: error instanceof Error ? error.message : 'Unknown error' },
    });
    throw error;
  }
}

export default callAI;
