import { Injectable, Logger, Scope } from '@nestjs/common';
import * as fs from 'fs';
import * as Sentry from '@sentry/nestjs';
import { trace } from '@opentelemetry/api';

export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR' | 'FATAL';

/** Higher means more severe; used to decide whether an entry meets the
 *  configured minimum level (#2266). */
const LEVEL_PRIORITY: Record<LogLevel, number> = {
  DEBUG: 10,
  INFO: 20,
  WARN: 30,
  ERROR: 40,
  FATAL: 50,
};

export interface LogContext {
  service?: string;
  method?: string;
  userId?: string;
  requestId?: string;
  correlationId?: string;
  traceId?: string;
  spanId?: string;
  duration?: number;
  context?: any;
}

export interface LogEntry extends LogContext {
  timestamp: string;
  level: LogLevel;
  message: string;
  error?: string;
}

/** A destination log entries are written to. */
export interface LogTransport {
  write(entry: LogEntry): void;
}

/** Local, non-durable: NestJS console output. Always available for dev. */
export class ConsoleTransport implements LogTransport {
  constructor(
    private readonly nestLogger: Logger = new Logger(LoggerService.name),
  ) {}

  write(entry: LogEntry): void {
    // Pass the entry as structured metadata rather than a pre-stringified
    // message: the application logger already emits JSON, so stringifying
    // here would double-encode the entry into one escaped `message` string.
    const { message, level, ...meta } = entry;
    const payload = { ...meta, logLevel: level };
    if (level === 'ERROR' || level === 'FATAL') {
      this.nestLogger.error(message, payload);
    } else if (level === 'WARN') {
      this.nestLogger.warn(message, payload);
    } else if (level === 'DEBUG') {
      this.nestLogger.debug(message, payload);
    } else {
      this.nestLogger.log(message, payload);
    }
  }
}

/** Local, non-durable: append-only file on the instance's own disk. */
export class FileTransport implements LogTransport {
  constructor(private readonly filePath: string) {}

  write(entry: LogEntry): void {
    fs.appendFileSync(this.filePath, JSON.stringify(entry) + '\n');
  }
}

/**
 * Durable sink: ships WARN+ entries to Sentry so they survive instance
 * restarts and scale-in. Silently disabled when SENTRY_DSN isn't set.
 */
export class SentryTransport implements LogTransport {
  write(entry: LogEntry): void {
    const { level, message, error, timestamp, ...extra } = entry;
    if (level === 'ERROR' || level === 'FATAL') {
      Sentry.captureException(new Error(error || message), {
        level: level === 'FATAL' ? 'fatal' : 'error',
        extra: { message, timestamp, ...extra },
      });
    } else if (level === 'WARN') {
      Sentry.captureMessage(message, { level: 'warning', extra });
    } else {
      Sentry.addBreadcrumb({
        category: 'log',
        level: 'info',
        message,
        data: extra,
      });
    }
  }
}

const TRANSPORT_FACTORIES: Record<
  string,
  (env: NodeJS.ProcessEnv) => LogTransport | null
> = {
  console: () => new ConsoleTransport(),
  file: (env) => new FileTransport(env.LOG_FILE || 'logs/app.log'),
  sentry: (env) => (env.SENTRY_DSN ? new SentryTransport() : null),
};

/**
 * Reads LOG_TRANSPORT (comma-separated, e.g. "console,sentry") to pick
 * transports. Defaults to console-only in development/test, and
 * console+sentry in staging/production so logs reach a durable sink there
 * without any extra configuration.
 */
export function resolveTransports(
  env: NodeJS.ProcessEnv = process.env,
): LogTransport[] {
  const configured = env.LOG_TRANSPORT;
  const names = configured
    ? configured
        .split(',')
        .map((name) => name.trim().toLowerCase())
        .filter(Boolean)
    : env.NODE_ENV === 'production' || env.NODE_ENV === 'staging'
      ? ['console', 'sentry']
      : ['console'];

  const transports = names
    .map((name) => TRANSPORT_FACTORIES[name]?.(env))
    .filter((t): t is LogTransport => t != null);

  return transports.length > 0 ? transports : [new ConsoleTransport()];
}

/**
 * Reads LOG_LEVEL (DEBUG, INFO, WARN, ERROR, or FATAL) to pick the minimum
 * level that actually gets written. Defaults to DEBUG in development/test
 * so nothing is silently dropped locally, and INFO in staging/production so
 * routine request-scoped debug logging doesn't flood durable sinks there.
 */
export function resolveLogLevel(env: NodeJS.ProcessEnv = process.env): LogLevel {
  const configured = env.LOG_LEVEL?.trim().toUpperCase();
  if (configured && configured in LEVEL_PRIORITY) {
    return configured as LogLevel;
  }
  return env.NODE_ENV === 'production' || env.NODE_ENV === 'staging'
    ? 'INFO'
    : 'DEBUG';
}

@Injectable({ scope: Scope.TRANSIENT })
export class LoggerService {
  private readonly transports: LogTransport[];
  private readonly minLevel: LogLevel;

  constructor() {
    this.transports = resolveTransports();
    this.minLevel = resolveLogLevel();
  }

  /** Whether an entry at this level would actually be written, given the
   *  configured LOG_LEVEL. */
  isLevelEnabled(level: LogLevel): boolean {
    return LEVEL_PRIORITY[level] >= LEVEL_PRIORITY[this.minLevel];
  }

  private log(
    level: LogLevel,
    message: string,
    context: LogContext = {},
    error?: Error,
  ) {
    if (!this.isLevelEnabled(level)) return;
    const activeSpanContext = trace.getActiveSpan()?.spanContext();
    const logEntry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      traceId: activeSpanContext?.traceId,
      spanId: activeSpanContext?.spanId,
      ...context,
      message,
      error: error ? error.stack || error.message : undefined,
    };
    for (const transport of this.transports) {
      transport.write(logEntry);
    }
  }

  debug(message: string, context?: LogContext) {
    this.log('DEBUG', message, context);
  }
  info(message: string, context?: LogContext) {
    this.log('INFO', message, context);
  }
  warn(message: string, context?: LogContext) {
    this.log('WARN', message, context);
  }
  error(message: string, error?: Error, context?: LogContext) {
    this.log('ERROR', message, context, error);
  }
  fatal(message: string, error?: Error, context?: LogContext) {
    this.log('FATAL', message, context, error);
  }
}
