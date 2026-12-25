import type { TaskLogEntry } from './types';

const SECRET_PATTERNS: RegExp[] = [
  /AIza[0-9A-Za-z\-_]{20,}/g,
  /sk-[0-9A-Za-z\-_]{16,}/g,
  /(Bearer\s+)[0-9A-Za-z\-._~+/]+=*/gi,
  /(x-goog-api-key["']?\s*[:=]\s*["']?)[^\s"',}]+/gi,
  /(api[_-]?key["']?\s*[:=]\s*["']?)[^\s"',}]+/gi,
];

export function redactSecrets(input: string): string {
  let result = input;
  for (const pattern of SECRET_PATTERNS) {
    result = result.replace(pattern, (match, prefix?: string) => {
      if (prefix && match.startsWith(prefix)) {
        return `${prefix}[REDACTED]`;
      }
      return '[REDACTED]';
    });
  }
  return result;
}

export function maskApiKey(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '****';
  return `${trimmed.slice(0, 4)}****${trimmed.slice(-4)}`;
}

export function redactUnknown(value: unknown): unknown {
  if (typeof value === 'string') return redactSecrets(value);
  if (Array.isArray(value)) return value.map(redactUnknown);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (/api[_-]?key|secret|password|token|authorization/i.test(k) && typeof v === 'string') {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactUnknown(v);
      }
    }
    return out;
  }
  return value;
}

export type LogSink = (entry: Omit<TaskLogEntry, 'id' | 'createdAt'>) => void;

export interface AppLogger {
  debug(source: string, message: string, meta?: Record<string, unknown>, taskId?: string | null): void;
  info(source: string, message: string, meta?: Record<string, unknown>, taskId?: string | null): void;
  warn(source: string, message: string, meta?: Record<string, unknown>, taskId?: string | null): void;
  error(source: string, message: string, meta?: Record<string, unknown>, taskId?: string | null): void;
}

export function createLogger(sink: LogSink): AppLogger {
  const emit = (
    level: TaskLogEntry['level'],
    source: string,
    message: string,
    meta?: Record<string, unknown>,
    taskId?: string | null,
  ) => {
    sink({
      taskId: taskId ?? null,
      level,
      source,
      message: redactSecrets(message),
      meta: meta ? (redactUnknown(meta) as Record<string, unknown>) : null,
    });
  };

  return {
    debug: (s, m, meta, t) => emit('debug', s, m, meta, t),
    info: (s, m, meta, t) => emit('info', s, m, meta, t),
    warn: (s, m, meta, t) => emit('warn', s, m, meta, t),
    error: (s, m, meta, t) => emit('error', s, m, meta, t),
  };
}
