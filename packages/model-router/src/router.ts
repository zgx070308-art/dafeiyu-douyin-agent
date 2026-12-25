import type { DaFeiYuDatabase, StoredModelConfigRow } from '@dafeiyu/database';
import {
  maskApiKey,
  redactSecrets,
  type AppLogger,
  type ModelConfig,
  type ModelProvider,
  type ModelTaskSlot,
} from '@dafeiyu/shared';
import type { SecretCipher } from './cipher';

export interface ChatRequest {
  slot?: ModelTaskSlot;
  modelConfigId?: string;
  taskId?: string | null;
  systemPrompt?: string;
  prompt: string;
  imageBase64Png?: string;
  maxOutputTokens?: number;
  dailyBudgetTokens?: number;
}

export interface ChatResponse {
  text: string;
  provider: ModelProvider;
  modelName: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
}

export interface ModelTestResult {
  ok: boolean;
  provider: ModelProvider;
  modelName: string;
  latencyMs: number;
  replyPreview: string;
  visionChecked: boolean;
  visionSupported: boolean | null;
  errorMessage: string | null;
}

// Minimal valid 1x1 PNG image (base64) for real vision endpoint verification
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

export function stripSecret(row: StoredModelConfigRow): ModelConfig {
  const { apiKeyEncrypted: _ignored, ...safe } = row;
  return safe;
}

export function estimateCostUsd(
  promptTokens: number,
  completionTokens: number,
  inputPricePer1M: number,
  outputPricePer1M: number,
): number {
  return (promptTokens / 1_000_000) * inputPricePer1M + (completionTokens / 1_000_000) * outputPricePer1M;
}

export class ModelRouter {
  constructor(
    private readonly db: DaFeiYuDatabase,
    private readonly cipher: SecretCipher,
    private readonly logger?: AppLogger,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  public listModels(): ModelConfig[] {
    return this.db.listStoredModels().map(stripSecret);
  }

  public saveModel(input: {
    id?: string;
    name: string;
    provider: ModelProvider;
    baseUrl: string;
    modelName: string;
    supportsVision: boolean;
    inputPricePer1M: number;
    outputPricePer1M: number;
    apiKey?: string;
    isDefault: boolean;
  }): ModelConfig {
    let apiKeyEncrypted: string | undefined;
    let apiKeyHint: string | undefined;
    if (input.apiKey !== undefined && input.apiKey.trim().length > 0) {
      apiKeyEncrypted = this.cipher.encrypt(input.apiKey.trim());
      apiKeyHint = maskApiKey(input.apiKey.trim());
    }
    const saved = this.db.upsertModelConfig({
      id: input.id,
      name: input.name,
      provider: input.provider,
      baseUrl: input.baseUrl.replace(/\/+$/, ''),
      modelName: input.modelName,
      supportsVision: input.supportsVision,
      inputPricePer1M: input.inputPricePer1M,
      outputPricePer1M: input.outputPricePer1M,
      apiKeyEncrypted,
      apiKeyHint,
      isDefault: input.isDefault,
    });
    this.logger?.info('model-router', `已保存模型配置: ${saved.name} (${saved.provider}/${saved.modelName})`);
    return stripSecret(saved);
  }

  public deleteModel(id: string): void {
    this.db.deleteModelConfig(id);
    this.logger?.info('model-router', `已删除模型配置: ${id}`);
  }

  public resolveModel(slot: ModelTaskSlot, modelConfigId?: string, slotMap?: Record<ModelTaskSlot, string | null>): StoredModelConfigRow {
    const all = this.db.listStoredModels();
    if (all.length === 0) {
      throw new Error('尚未配置任何模型 API，请先前往「模型与 API 配置」添加模型。');
    }
    if (modelConfigId) {
      const exact = all.find((m) => m.id === modelConfigId);
      if (exact) return exact;
    }
    const slotId = slotMap?.[slot] ?? slotMap?.default ?? null;
    if (slotId) {
      const mapped = all.find((m) => m.id === slotId);
      if (mapped) return mapped;
    }
    return all.find((m) => m.isDefault) ?? all[0];
  }

  public async testModel(id: string, checkVision = false): Promise<ModelTestResult> {
    const row = this.db.getStoredModel(id);
    if (!row) {
      throw new Error('未找到指定的模型配置');
    }
    const started = Date.now();
    try {
      const res = await this.invokeRaw(row, {
        prompt: '请只回复 OK',
        maxOutputTokens: 20,
      });
      let visionSupported: boolean | null = null;
      if (checkVision) {
        try {
          await this.invokeRaw(row, {
            prompt: '请描述这张图片的颜色（一个词）',
            imageBase64Png: TINY_PNG_BASE64,
            maxOutputTokens: 20,
          });
          visionSupported = true;
        } catch {
          visionSupported = false;
        }
      }
      const latencyMs = Date.now() - started;
      this.db.insertModelUsage({
        taskId: null,
        modelConfigId: row.id,
        provider: row.provider,
        modelName: row.modelName,
        promptTokens: res.promptTokens,
        completionTokens: res.completionTokens,
        totalTokens: res.totalTokens,
        estimatedCostUsd: res.estimatedCostUsd,
        latencyMs,
        success: true,
        errorMessage: null,
      });
      this.logger?.info('model-router', `模型连通性测试通过: ${row.name} (${latencyMs}ms)`);
      return {
        ok: true,
        provider: row.provider,
        modelName: row.modelName,
        latencyMs,
        replyPreview: res.text.slice(0, 120),
        visionChecked: checkVision,
        visionSupported,
        errorMessage: null,
      };
    } catch (err) {
      const latencyMs = Date.now() - started;
      const msg = redactSecrets(err instanceof Error ? err.message : String(err));
      this.db.insertModelUsage({
        taskId: null,
        modelConfigId: row.id,
        provider: row.provider,
        modelName: row.modelName,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        latencyMs,
        success: false,
        errorMessage: msg,
      });
      this.logger?.warn('model-router', `模型连通性测试失败: ${row.name} - ${msg}`);
      return {
        ok: false,
        provider: row.provider,
        modelName: row.modelName,
        latencyMs,
        replyPreview: '',
        visionChecked: checkVision,
        visionSupported: checkVision ? false : null,
        errorMessage: msg,
      };
    }
  }

  public async chat(req: ChatRequest, slotMap?: Record<ModelTaskSlot, string | null>): Promise<ChatResponse> {
    if (req.dailyBudgetTokens && req.dailyBudgetTokens > 0) {
      const summary = this.db.getUsageSummary();
      if (summary.totalTokens >= req.dailyBudgetTokens) {
        throw new Error(
          `今日 Token 预算已用尽 (${summary.totalTokens} / ${req.dailyBudgetTokens})`,
        );
      }
    }

    const row = this.resolveModel(req.slot ?? 'chat', req.modelConfigId, slotMap);
    const started = Date.now();
    try {
      const res = await this.invokeRaw(row, req);
      this.db.insertModelUsage({
        taskId: req.taskId ?? null,
        modelConfigId: row.id,
        provider: row.provider,
        modelName: row.modelName,
        promptTokens: res.promptTokens,
        completionTokens: res.completionTokens,
        totalTokens: res.totalTokens,
        estimatedCostUsd: res.estimatedCostUsd,
        latencyMs: res.latencyMs,
        success: true,
        errorMessage: null,
      });
      return res;
    } catch (err) {
      const latencyMs = Date.now() - started;
      const msg = redactSecrets(err instanceof Error ? err.message : String(err));
      this.db.insertModelUsage({
        taskId: req.taskId ?? null,
        modelConfigId: row.id,
        provider: row.provider,
        modelName: row.modelName,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        latencyMs,
        success: false,
        errorMessage: msg,
      });
      throw new Error(msg);
    }
  }

  private async invokeRaw(row: StoredModelConfigRow, req: ChatRequest): Promise<ChatResponse> {
    if (!row.apiKeyEncrypted) {
      throw new Error(`模型「${row.name}」尚未保存 API Key`);
    }
    const apiKey = this.cipher.decrypt(row.apiKeyEncrypted);
    if (!apiKey) {
      throw new Error(`无法解密模型「${row.name}」的 API Key`);
    }

    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);

    try {
      if (row.provider === 'gemini') {
        const endpoint = `${row.baseUrl.replace(/\/+$/, '')}/v1beta/models/${encodeURIComponent(row.modelName)}:generateContent`;
        const parts: Array<Record<string, unknown>> = [{ text: req.prompt }];
        if (req.imageBase64Png) {
          parts.push({
            inlineData: { mimeType: 'image/png', data: req.imageBase64Png },
          });
        }
        const body: Record<string, unknown> = {
          contents: [{ role: 'user', parts }],
          generationConfig: { maxOutputTokens: req.maxOutputTokens ?? 1024 },
        };
        if (req.systemPrompt) {
          body.systemInstruction = { parts: [{ text: req.systemPrompt }] };
        }
        const resp = await this.fetchFn(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
        if (!resp.ok) {
          const errObj = data.error as { message?: string } | undefined;
          throw new Error(errObj?.message || `Gemini HTTP ${resp.status}`);
        }
        const candidates = (data.candidates as Array<{ content?: { parts?: Array<{ text?: string }> } }>) ?? [];
        const text =
          candidates[0]?.content?.parts
            ?.map((p) => p.text ?? '')
            .join('')
            .trim() ?? '';
        const usage = (data.usageMetadata as Record<string, number> | undefined) ?? {};
        const promptTokens = Number(usage.promptTokenCount ?? 0);
        const completionTokens = Number(usage.candidatesTokenCount ?? 0);
        const totalTokens = Number(usage.totalTokenCount ?? promptTokens + completionTokens);
        return {
          text,
          provider: row.provider,
          modelName: row.modelName,
          promptTokens,
          completionTokens,
          totalTokens,
          estimatedCostUsd: estimateCostUsd(
            promptTokens,
            completionTokens,
            row.inputPricePer1M,
            row.outputPricePer1M,
          ),
          latencyMs: Date.now() - started,
        };
      }

      // OpenAI Compatible
      const cleanBase = row.baseUrl.replace(/\/+$/, '');
      const endpoint = cleanBase.endsWith('/v1')
        ? `${cleanBase}/chat/completions`
        : `${cleanBase}/v1/chat/completions`;
      const messages: Array<Record<string, unknown>> = [];
      if (req.systemPrompt) {
        messages.push({ role: 'system', content: req.systemPrompt });
      }
      if (req.imageBase64Png) {
        messages.push({
          role: 'user',
          content: [
            { type: 'text', text: req.prompt },
            {
              type: 'image_url',
              image_url: { url: `data:image/png;base64,${req.imageBase64Png}` },
            },
          ],
        });
      } else {
        messages.push({ role: 'user', content: req.prompt });
      }

      const resp = await this.fetchFn(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: row.modelName,
          messages,
          max_tokens: req.maxOutputTokens ?? 1024,
        }),
        signal: controller.signal,
      });
      const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        const errObj = data.error as { message?: string } | undefined;
        throw new Error(errObj?.message || `OpenAI 兼容接口 HTTP ${resp.status}`);
      }
      const choices = (data.choices as Array<{ message?: { content?: string } }>) ?? [];
      const text = String(choices[0]?.message?.content ?? '').trim();
      const usage = (data.usage as Record<string, number> | undefined) ?? {};
      const promptTokens = Number(usage.prompt_tokens ?? 0);
      const completionTokens = Number(usage.completion_tokens ?? 0);
      const totalTokens = Number(usage.total_tokens ?? promptTokens + completionTokens);
      return {
        text,
        provider: row.provider,
        modelName: row.modelName,
        promptTokens,
        completionTokens,
        totalTokens,
        estimatedCostUsd: estimateCostUsd(
          promptTokens,
          completionTokens,
          row.inputPricePer1M,
          row.outputPricePer1M,
        ),
        latencyMs: Date.now() - started,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
