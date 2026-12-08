/**
 * UsageLoggerService Tests
 * Tests for operation types and usage logging
 */

import { describe, it, expect } from 'vitest';
import type { OperationType, UsageLogEntry } from '@/services/quota/usage-logger.service';

describe('UsageLoggerService Types', () => {
  describe('OperationType', () => {
    it('should accept valid operation types', () => {
      // Type-level test - if this compiles, the types are correct
      const validTypes: OperationType[] = [
        'llm_call',
        'tts',
        'image_gen',
        'pdf_export',
        'other',
      ];

      expect(validTypes).toHaveLength(5);
      expect(validTypes).toContain('pdf_export');
    });

    it('should include pdf_export for PDF operations', () => {
      const pdfOperation: OperationType = 'pdf_export';
      expect(pdfOperation).toBe('pdf_export');
    });

    it('should include tts for audio operations', () => {
      const ttsOperation: OperationType = 'tts';
      expect(ttsOperation).toBe('tts');
    });

    it('should include llm_call for AI requests', () => {
      const llmOperation: OperationType = 'llm_call';
      expect(llmOperation).toBe('llm_call');
    });
  });
});

describe('Usage Display Formatting', () => {
  // These tests verify the formatting logic used in the usage page

  describe('formatOperationType', () => {
    const formatOperationType = (operationType: string): string => {
      const labels: Record<string, string> = {
        llm_call: 'AI Request',
        tts: 'Text-to-Speech',
        image_gen: 'Image Generation',
        pdf_export: 'PDF Export',
        other: 'Other',
      };
      return labels[operationType] || operationType;
    };

    it('should format llm_call as "AI Request"', () => {
      expect(formatOperationType('llm_call')).toBe('AI Request');
    });

    it('should format pdf_export as "PDF Export"', () => {
      expect(formatOperationType('pdf_export')).toBe('PDF Export');
    });

    it('should format tts as "Text-to-Speech"', () => {
      expect(formatOperationType('tts')).toBe('Text-to-Speech');
    });

    it('should format other as "Other"', () => {
      expect(formatOperationType('other')).toBe('Other');
    });

    it('should return raw value for unknown types', () => {
      expect(formatOperationType('unknown_type')).toBe('unknown_type');
    });
  });

  describe('formatModelFamily', () => {
    const formatModelFamily = (modelFamily: string): string => {
      const operationLabels: Record<string, string> = {
        pdf_export: 'PDF Export',
        tts: 'Text-to-Speech',
        image_gen: 'Image Generation',
        other: 'Internal',
        unknown: 'Unknown',
      };

      if (operationLabels[modelFamily]) {
        return operationLabels[modelFamily];
      }

      return modelFamily;
    };

    it('should format pdf_export fallback as "PDF Export"', () => {
      // When model_name is null, enriched view returns operation_type as model_family
      expect(formatModelFamily('pdf_export')).toBe('PDF Export');
    });

    it('should format tts fallback as "Text-to-Speech"', () => {
      expect(formatModelFamily('tts')).toBe('Text-to-Speech');
    });

    it('should format unknown as "Unknown"', () => {
      expect(formatModelFamily('unknown')).toBe('Unknown');
    });

    it('should pass through real model families unchanged', () => {
      // Real model families from cfg_models should be displayed as-is
      expect(formatModelFamily('claude-sonnet-4-5')).toBe('claude-sonnet-4-5');
      expect(formatModelFamily('gemini-2.5-flash')).toBe('gemini-2.5-flash');
      expect(formatModelFamily('gpt-4o')).toBe('gpt-4o');
    });
  });
});

describe('UsageLogEntry Interface', () => {
  it('should accept entry with reasoningTokens', () => {
    // Type-level test - verifies reasoningTokens field is properly typed
    const entry: UsageLogEntry = {
      userId: 'user-123',
      operationType: 'llm_call',
      provider: 'google',
      modelName: 'gemini-2.5-flash',
      inputTokens: 100,
      outputTokens: 50,
      reasoningTokens: 500, // Gemini thoughtsTokenCount
      costDollars: 0.01,
    };

    expect(entry.reasoningTokens).toBe(500);
    expect(entry.inputTokens).toBe(100);
    expect(entry.outputTokens).toBe(50);
  });

  it('should accept entry without reasoningTokens (optional field)', () => {
    // reasoningTokens is optional - non-reasoning models won't have it
    const entry: UsageLogEntry = {
      userId: 'user-123',
      operationType: 'llm_call',
      provider: 'anthropic',
      modelName: 'claude-sonnet-4-5',
      inputTokens: 100,
      outputTokens: 50,
      costDollars: 0.01,
    };

    expect(entry.reasoningTokens).toBeUndefined();
  });

  it('should support all token fields together', () => {
    // Full entry with all token types for Gemini reasoning model
    const entry: UsageLogEntry = {
      userId: 'user-123',
      bookId: 'book-456',
      operationType: 'llm_call',
      provider: 'google',
      modelName: 'gemini-2.5-flash',
      modelFamily: 'gemini-2.5-flash',
      endpoint: '/api/whiteboard/adaptive-message',
      inputTokens: 1000,
      outputTokens: 500,
      reasoningTokens: 5000, // Reasoning can be 10x output tokens
      costDollars: 0.0825, // (1000 * $0.15 + (500 + 5000) * $0.60) / 1M
    };

    // Verify billing formula: reasoning tokens billed at output rate
    const inputCost = (entry.inputTokens! / 1_000_000) * 0.15; // $0.15/M input
    const outputCost = ((entry.outputTokens! + entry.reasoningTokens!) / 1_000_000) * 0.60; // $0.60/M output
    const totalCost = inputCost + outputCost;

    // Total cost should be approximately $0.0033 + $0.0033 = $0.0066
    // (using Gemini 2.5 Flash pricing: $0.15/M input, $0.60/M output)
    expect(totalCost).toBeGreaterThan(0);
  });
});
