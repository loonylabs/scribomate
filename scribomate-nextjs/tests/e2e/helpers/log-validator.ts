/**
 * Log Validator Helper
 * Reads and validates backend LLM logs for E2E test assertions
 */

import * as fs from 'fs';
import * as path from 'path';

// LLM request logs written by the app (logs/llm/<provider>/requests); override with LLM_LOG_DIR
const LOG_BASE = process.env.LLM_LOG_DIR ?? path.resolve(__dirname, '../../../logs/llm');

export interface LogEntry {
  filename: string;
  timestamp: Date;
  provider: string;
  model: string;
  baseUrl: string;
  useCase: string;
  sessionId: string;
  systemMessage: string;
  userMessage: string;
  response: string;
  requestData: Record<string, unknown>;
  responseData: Record<string, unknown>;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    cost?: number;
  };
}

export interface LogValidationResult {
  success: boolean;
  errors: string[];
  log: LogEntry | null;
}

/**
 * LogValidator - Finds and parses backend LLM logs for test validation
 */
export class LogValidator {
  private startTime: Date;
  private logDirs: string[];

  constructor() {
    this.startTime = new Date();
    // Support multiple providers
    this.logDirs = [
      path.join(LOG_BASE, 'vertex', 'requests'),
      path.join(LOG_BASE, 'anthropic', 'requests'),
      path.join(LOG_BASE, 'google', 'requests')
    ];
  }

  /**
   * Mark the start time for log filtering
   * Only logs created after this time will be considered
   */
  markStart(): void {
    this.startTime = new Date();
    console.log(`[LogValidator] Start time marked: ${this.startTime.toISOString()}`);
  }

  /**
   * Find all logs for a specific use case since markStart()
   */
  async findLogsForUseCase(useCase: string, options: { waitMs?: number } = {}): Promise<LogEntry[]> {
    const { waitMs = 0 } = options;

    if (waitMs > 0) {
      await this.sleep(waitMs);
    }

    const logs: LogEntry[] = [];

    for (const dir of this.logDirs) {
      if (!fs.existsSync(dir)) continue;

      const files = fs.readdirSync(dir)
        .filter(f => f.toLowerCase().includes(useCase.toLowerCase()))
        .filter(f => f.endsWith('.md'))
        .filter(f => this.isAfterStart(f))
        .sort()
        .reverse(); // newest first

      for (const file of files) {
        try {
          const log = this.parseLogFile(path.join(dir, file));
          logs.push(log);
        } catch (error) {
          console.error(`[LogValidator] Failed to parse ${file}:`, error);
        }
      }
    }

    console.log(`[LogValidator] Found ${logs.length} logs for use case "${useCase}"`);
    return logs;
  }

  /**
   * Wait for a log to appear (with timeout)
   */
  async waitForLog(useCase: string, timeoutMs: number = 30000): Promise<LogEntry | null> {
    const startWait = Date.now();

    while (Date.now() - startWait < timeoutMs) {
      const logs = await this.findLogsForUseCase(useCase);
      if (logs.length > 0) {
        return logs[0];
      }
      await this.sleep(500);
    }

    console.error(`[LogValidator] Timeout waiting for log: ${useCase}`);
    return null;
  }

  /**
   * Validate that a log meets expectations
   */
  validateLog(log: LogEntry, expectations: {
    modelContains?: string;
    systemMessageContains?: string[];
    userMessageContains?: string[];
    responseContains?: string[];
    responseIsValidJson?: boolean;
    responseHasFields?: string[];
  }): LogValidationResult {
    const errors: string[] = [];

    // Model validation
    if (expectations.modelContains && !log.model.includes(expectations.modelContains)) {
      errors.push(`Model mismatch: expected "${expectations.modelContains}" in "${log.model}"`);
    }

    // System message validation
    if (expectations.systemMessageContains) {
      for (const expected of expectations.systemMessageContains) {
        if (!log.systemMessage.includes(expected)) {
          errors.push(`System message missing: "${expected}"`);
        }
      }
    }

    // User message validation
    if (expectations.userMessageContains) {
      for (const expected of expectations.userMessageContains) {
        if (!log.userMessage.includes(expected)) {
          errors.push(`User message missing: "${expected}"`);
        }
      }
    }

    // Response validation
    if (expectations.responseContains) {
      for (const expected of expectations.responseContains) {
        if (!log.response.includes(expected)) {
          errors.push(`Response missing: "${expected}"`);
        }
      }
    }

    // JSON validation
    if (expectations.responseIsValidJson) {
      try {
        const cleaned = this.cleanJsonResponse(log.response);
        JSON.parse(cleaned);
      } catch {
        errors.push('Response is not valid JSON');
      }
    }

    // Response fields validation
    if (expectations.responseHasFields) {
      try {
        const cleaned = this.cleanJsonResponse(log.response);
        const parsed = JSON.parse(cleaned);
        for (const field of expectations.responseHasFields) {
          if (!(field in parsed)) {
            errors.push(`Response missing field: "${field}"`);
          }
        }
      } catch {
        errors.push('Cannot validate fields - response is not valid JSON');
      }
    }

    return {
      success: errors.length === 0,
      errors,
      log
    };
  }

  /**
   * Get parsed JSON response from a log
   */
  getResponseJson<T = unknown>(log: LogEntry): T | null {
    try {
      const cleaned = this.cleanJsonResponse(log.response);
      return JSON.parse(cleaned) as T;
    } catch {
      return null;
    }
  }

  /**
   * Clean JSON response (remove markdown code blocks)
   */
  private cleanJsonResponse(response: string): string {
    // Remove ```json ... ``` wrappers
    let cleaned = response.replace(/^```json\s*/i, '').replace(/\s*```$/i, '');
    // Also handle ``` without json
    cleaned = cleaned.replace(/^```\s*/i, '').replace(/\s*```$/i, '');
    return cleaned.trim();
  }

  /**
   * Check if a filename timestamp is after the start time
   */
  private isAfterStart(filename: string): boolean {
    try {
      // Format: 2025-12-14T20-13-27-501Z_usecase.md
      const timestampPart = filename.split('_')[0];
      // Convert back to ISO format: 2025-12-14T20:13:27.501Z
      const isoTimestamp = timestampPart
        .replace(/^(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/, '$1:$2:$3.$4Z');

      const fileDate = new Date(isoTimestamp);
      return fileDate > this.startTime;
    } catch {
      return false;
    }
  }

  /**
   * Parse a markdown log file into a LogEntry
   */
  private parseLogFile(filePath: string): LogEntry {
    const content = fs.readFileSync(filePath, 'utf-8');
    const filename = path.basename(filePath);

    // Extract provider info
    const providerMatch = content.match(/\*\*Provider\*\*: (.+)/);
    const modelMatch = content.match(/\*\*Model\*\*: (.+)/);
    const baseUrlMatch = content.match(/\*\*Base URL\*\*: (.+)/);

    // Extract request info
    const requestTimestampMatch = content.match(/\*\*Request Timestamp\*\*: (.+)/);
    const useCaseMatch = content.match(/\*\*Use Case\*\*: (.+)/);
    const sessionIdMatch = content.match(/\*\*Session ID\*\*: (.+)/);

    // Extract messages
    const systemMatch = content.match(/## System Message\n```\n([\s\S]*?)\n```/);
    const userMatch = content.match(/## User Message\n```\n([\s\S]*?)\n```/);
    const responseMatch = content.match(/## Response\n```\n([\s\S]*?)\n```/);

    // Extract request/response data
    const requestDataMatch = content.match(/## Complete Request Data\n```json\n([\s\S]*?)\n```/);
    const responseDataMatch = content.match(/## Complete Response Data\n```json\n([\s\S]*?)\n```/);

    // Parse usage info
    let usage: LogEntry['usage'] | undefined;
    if (responseDataMatch) {
      try {
        const responseData = JSON.parse(responseDataMatch[1]);
        if (responseData.usage) {
          usage = {
            promptTokens: responseData.usage.prompt_tokens,
            completionTokens: responseData.usage.completion_tokens,
            totalTokens: responseData.usage.total_tokens,
            cost: responseData.usage.cost
          };
        }
      } catch {
        // Ignore parsing errors
      }
    }

    return {
      filename,
      timestamp: requestTimestampMatch ? new Date(requestTimestampMatch[1]) : new Date(),
      provider: providerMatch?.[1] || 'unknown',
      model: modelMatch?.[1] || 'unknown',
      baseUrl: baseUrlMatch?.[1] || '',
      useCase: useCaseMatch?.[1] || 'unknown',
      sessionId: sessionIdMatch?.[1] || '',
      systemMessage: systemMatch?.[1] || '',
      userMessage: userMatch?.[1] || '',
      response: responseMatch?.[1] || '',
      requestData: requestDataMatch ? this.tryParseJson(requestDataMatch[1]) : {},
      responseData: responseDataMatch ? this.tryParseJson(responseDataMatch[1]) : {},
      usage
    };
  }

  private tryParseJson(str: string): Record<string, unknown> {
    try {
      return JSON.parse(str);
    } catch {
      return {};
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

/**
 * Create a new LogValidator instance
 * Convenience function for test files
 */
export function createLogValidator(): LogValidator {
  return new LogValidator();
}
