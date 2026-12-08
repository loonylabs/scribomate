/**
 * Logging Utility for Next.js API Routes
 *
 * Simple structured logging that works in both development and production.
 * In production on Railway, console.log output is captured by the platform.
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogMetadata {
  context?: string;
  error?: string;
  metadata?: Record<string, unknown>;
  /** Allow additional properties for flexible logging */
  [key: string]: unknown;
}

interface LogEntry {
  level: LogLevel;
  message: string;
  timestamp: string;
  context?: string;
  error?: string;
  metadata?: Record<string, unknown>;
}

const isDevelopment = process.env.NODE_ENV === 'development';
const logLevel = (process.env.LOG_LEVEL as LogLevel) || (isDevelopment ? 'debug' : 'info');

const logLevels: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

function shouldLog(level: LogLevel): boolean {
  return logLevels[level] >= logLevels[logLevel];
}

const isTest = process.env.NODE_ENV === 'test' || process.env.VITEST;

function formatLog(entry: LogEntry): string {
  if (isTest) {
    // Simple format for tests - matches old console.* output for test compatibility
    const contextStr = entry.context ? `[${entry.context}] ` : '';
    const metaStr = entry.metadata ? ` ${JSON.stringify(entry.metadata)}` : '';
    return `${contextStr}${entry.message}${metaStr}`;
  }
  if (isDevelopment) {
    // Pretty format for development
    const contextStr = entry.context ? `[${entry.context}]` : '';
    const errorStr = entry.error ? ` - ERROR: ${entry.error}` : '';
    const metaStr = entry.metadata ? ` ${JSON.stringify(entry.metadata)}` : '';
    return `${entry.timestamp} ${entry.level.toUpperCase()} ${contextStr} ${entry.message}${errorStr}${metaStr}`;
  }
  // JSON format for production (better for log aggregation)
  return JSON.stringify(entry);
}

function log(level: LogLevel, message: string, options?: LogMetadata): void {
  if (!shouldLog(level)) return;

  // Extract known properties, merge rest into metadata
  const { context, error, metadata, ...rest } = options || {};
  const mergedMetadata = Object.keys(rest).length > 0
    ? { ...metadata, ...rest }
    : metadata;

  const entry: LogEntry = {
    level,
    message,
    timestamp: new Date().toISOString(),
    context,
    error,
    metadata: mergedMetadata,
  };

  const formatted = formatLog(entry);

  switch (level) {
    case 'debug':
      console.debug(formatted);
      break;
    case 'info':
      console.info(formatted);
      break;
    case 'warn':
      console.warn(formatted);
      break;
    case 'error':
      console.error(formatted);
      break;
  }
}

/**
 * Logger with context-aware methods
 *
 * Usage:
 * ```typescript
 * logger.info('User logged in', { context: 'AuthService', metadata: { userId: '123' } });
 * logger.error('Failed to process', { context: 'AIService', metadata: { error: err.message } });
 * ```
 */
export const logger = {
  debug: (message: string, options?: LogMetadata) => log('debug', message, options),
  info: (message: string, options?: LogMetadata) => log('info', message, options),
  warn: (message: string, options?: LogMetadata) => log('warn', message, options),
  error: (message: string, options?: LogMetadata) => log('error', message, options),
};

export default logger;
