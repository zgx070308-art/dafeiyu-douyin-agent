import { describe, it, expect, vi } from 'vitest';
import { DaFeiYuDatabase } from '@dafeiyu/database';
import { createLocalAesCipher } from './cipher';
import { ModelRouter } from './router';

describe('@dafeiyu/model-router', () => {
  it('encrypts API key at rest and tracks OpenAI-compatible usage accurately', async () => {
    const db = new DaFeiYuDatabase({ filePath: ':memory:' });
    await db.init();
    const cipher = createLocalAesCipher();
    const mockFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: 'OK' } }],
        usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 },
      }),
    })) as unknown as typeof fetch;

    const router = new ModelRouter(db, cipher, undefined, mockFetch);
    const saved = router.saveModel({
      name: '测试 OpenAI 兼容',
      provider: 'openai_compatible',
      baseUrl: 'https://api.example.com',
      modelName: 'gpt-4o-mini',
      supportsVision: true,
      inputPricePer1M: 0.15,
      outputPricePer1M: 0.6,
      apiKey: 'sk-test-secret-1234567890',
      isDefault: true,
    });

    expect(saved.hasApiKey).toBe(true);
    expect(saved.apiKeyHint).toBe('sk-t****7890');
    const rawRow = db.getStoredModel(saved.id);
    expect(rawRow?.apiKeyEncrypted).not.toContain('sk-test-secret-1234567890');

    const testResult = await router.testModel(saved.id, true);
    expect(testResult.ok).toBe(true);
    expect(testResult.visionSupported).toBe(true);

    const usage = db.getUsageSummary();
    expect(usage.totalTokens).toBe(150);
    expect(usage.callCount).toBe(1);
    db.close();
  });

  it('enforces daily token budget before calling remote API', async () => {
    const db = new DaFeiYuDatabase({ filePath: ':memory:' });
    await db.init();
    const cipher = createLocalAesCipher();
    const mockFetch = vi.fn();
    const router = new ModelRouter(db, cipher, undefined, mockFetch as unknown as typeof fetch);

    router.saveModel({
      name: 'Gemini',
      provider: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com',
      modelName: 'gemini-2.5-flash',
      supportsVision: true,
      inputPricePer1M: 0,
      outputPricePer1M: 0,
      apiKey: 'AIzaTestKey123456789012345',
      isDefault: true,
    });
    db.insertModelUsage({
      taskId: null,
      modelConfigId: null,
      provider: 'gemini',
      modelName: 'gemini-2.5-flash',
      promptTokens: 500,
      completionTokens: 500,
      totalTokens: 1000,
      estimatedCostUsd: 0,
      latencyMs: 10,
      success: true,
      errorMessage: null,
    });

    await expect(
      router.chat({ prompt: 'hi', dailyBudgetTokens: 1000 }),
    ).rejects.toThrow('今日 Token 预算已用尽');
    expect(mockFetch).not.toHaveBeenCalled();
    db.close();
  });
});
