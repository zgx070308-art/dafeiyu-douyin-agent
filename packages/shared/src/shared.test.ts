import { describe, it, expect } from 'vitest';
import {
  redactSecrets,
  redactUnknown,
  maskApiKey,
  ModelSaveSchema,
  BrowserNavigateSchema,
  TaskCreateSchema,
} from './index';

describe('@dafeiyu/shared', () => {
  it('redacts API keys from log strings', () => {
    const sample = 'Failed calling sk-1234567890abcdef1234 and AIzaSyDummyKey123456789012345';
    const out = redactSecrets(sample);
    expect(out).not.toContain('sk-1234567890abcdef1234');
    expect(out).not.toContain('AIzaSyDummyKey123456789012345');
    expect(out).toContain('[REDACTED]');
  });

  it('redacts sensitive object properties recursively', () => {
    const out = redactUnknown({ apiKey: 'secret-value', nested: { authorization: 'Bearer abcdef' }, ok: 42 });
    expect(out).toEqual({ apiKey: '[REDACTED]', nested: { authorization: '[REDACTED]' }, ok: 42 });
  });

  it('masks API key for display hint', () => {
    expect(maskApiKey('AIzaSy1234567890')).toBe('AIza****7890');
    expect(maskApiKey('short')).toBe('****');
  });

  it('validates model save schema and rejects unsafe URLs', () => {
    const valid = ModelSaveSchema.safeParse({
      name: 'Gemini 测试',
      provider: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com',
      modelName: 'gemini-2.5-flash',
    });
    expect(valid.success).toBe(true);

    const invalid = ModelSaveSchema.safeParse({
      name: 'Bad',
      provider: 'gemini',
      baseUrl: 'file:///etc/passwd',
      modelName: 'test',
    });
    expect(invalid.success).toBe(false);
  });

  it('rejects javascript: navigation URLs', () => {
    expect(BrowserNavigateSchema.safeParse({ url: 'javascript:alert(1)' }).success).toBe(false);
    expect(BrowserNavigateSchema.safeParse({ url: 'https://www.douyin.com' }).success).toBe(true);
  });

  it('validates task creation payload', () => {
    expect(TaskCreateSchema.safeParse({ title: '诊断检查', kind: 'system_diagnostic' }).success).toBe(true);
    expect(TaskCreateSchema.safeParse({ title: '', kind: 'chat' }).success).toBe(false);
  });
});
