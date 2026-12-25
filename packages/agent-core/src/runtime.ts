import type { DaFeiYuDatabase } from '@dafeiyu/database';
import type { MemoryService } from '@dafeiyu/memory';
import type { ModelRouter } from '@dafeiyu/model-router';
import type { BrowserEngine } from '@dafeiyu/browser-engine';
import {
  nowIso,
  redactSecrets,
  type AgentTask,
  type AppLogger,
  type TaskKind,
} from '@dafeiyu/shared';
import type { AgentHostAdapter, AgentTool, AutopilotRunner, ToolExecutionContext } from './adapter';

export interface AgentRuntimeDeps {
  db: DaFeiYuDatabase;
  memory: MemoryService;
  modelRouter: ModelRouter;
  browser: BrowserEngine;
  logger: AppLogger;
  defaultUserDataDir: string;
  hostAdapter?: AgentHostAdapter;
  autopilot?: AutopilotRunner;
}

export class AgentRuntime {
  private readonly tools = new Map<string, AgentTool>();
  private readonly controllers = new Map<string, AbortController>();
  private readonly runningIds = new Set<string>();
  private readonly pausedIds = new Set<string>();
  private readonly queue: string[] = [];

  constructor(private readonly deps: AgentRuntimeDeps) {
    this.registerBuiltInTools();
  }

  public registerTool(tool: AgentTool): void {
    this.tools.set(tool.name, tool);
  }

  public listTools(): Array<{ name: string; description: string; kinds: TaskKind[] }> {
    return Array.from(this.tools.values()).map((t) => ({
      name: t.name,
      description: t.description,
      kinds: t.kinds,
    }));
  }

  private registerBuiltInTools(): void {
    this.registerTool({
      name: 'system_diagnostic',
      description: '读取数据库、内存与浏览器检测状态，生成真实运行快照。',
      kinds: ['system_diagnostic'],
      execute: async () => {
        const mem = process.memoryUsage();
        return {
          status: 'ok',
          nodeVersion: process.version,
          platform: process.platform,
          arch: process.arch,
          memoryRssMb: Math.round(mem.rss / 1024 / 1024),
          dbReady: this.deps.db.isReady(),
          dbSchemaVersion: this.deps.db.getSchemaVersion(),
          browser: this.deps.browser.getState(),
          counts: this.deps.db.getCounts(),
        };
      },
    });

    this.registerTool({
      name: 'chat_completion',
      description: '结合当前激活人格、兴趣画像与重要记忆，调用已配置的 LLM API 回复用户。',
      kinds: ['chat'],
      execute: async (input, ctx) => {
        const prompt = String(input.prompt ?? '').trim();
        if (!prompt) {
          throw new Error('缺少对话输入内容 (prompt)');
        }
        const settings = this.deps.db.getAppSettings(this.deps.defaultUserDataDir);
        const systemPrompt = this.deps.memory.buildSystemContext();
        const res = await this.deps.modelRouter.chat(
          {
            slot: 'chat',
            taskId: ctx.task.id,
            systemPrompt,
            prompt,
            dailyBudgetTokens: settings.dailyTokenBudget,
          },
          settings.defaultModelSlot,
        );
        ctx.reportTokens(res.totalTokens);
        return {
          reply: res.text,
          provider: res.provider,
          modelName: res.modelName,
          totalTokens: res.totalTokens,
          estimatedCostUsd: res.estimatedCostUsd,
          latencyMs: res.latencyMs,
        };
      },
    });

    this.registerTool({
      name: 'browser_check',
      description: '检查浏览器运行状态及当前页面元素摘要。',
      kinds: ['browser_check'],
      execute: async () => {
        const state = this.deps.browser.getState();
        if (!this.deps.browser.isRunning()) {
          return { running: false, state, message: '浏览器当前未启动' };
        }
        const summary = await this.deps.browser.readPageSummary();
        const video = await this.deps.browser.checkVideoPlayback();
        return { running: true, state, summary, video };
      },
    });

    this.registerTool({
      name: 'browser_navigate',
      description: '控制本机 Edge/Chrome 导航到指定 http(s) 页面。',
      kinds: ['browser_navigate'],
      execute: async (input) => {
        const url = String(input.url ?? '').trim();
        if (!url) throw new Error('缺少目标 URL');
        if (!this.deps.browser.isRunning()) {
          const settings = this.deps.db.getAppSettings(this.deps.defaultUserDataDir);
          await this.deps.browser.launch({
            preferredBrowser: settings.preferredBrowser,
            userDataDir: settings.browserUserDataDir,
            headless: settings.browserHeadless,
          });
        }
        const state = await this.deps.browser.navigate(url);
        return { navigated: true, state };
      },
    });

    this.registerTool({
      name: 'douyin_autopilot_tool',
      description: '启动抖音自主观看与视频学习会话（需已启动专用 Edge 浏览器）。',
      kinds: ['douyin_autopilot', 'video_learn'],
      execute: async (input, ctx) => {
        if (!this.deps.autopilot) {
          throw new Error('当前宿主未挂载抖音自主学习控制器 (DouyinAutopilotController)');
        }
        const state = this.deps.autopilot.start({
          targetVideoCount: Number(input.targetVideoCount ?? 5),
          minWatchSec: Number(input.minWatchSec ?? 6),
          maxWatchSec: Number(input.maxWatchSec ?? 20),
          captureFrames: input.captureFrames !== false,
          autoSaveNotes: input.autoSaveNotes !== false,
          autoUpdateInterests: input.autoUpdateInterests !== false,
          pauseBetweenVideosMs: Number(input.pauseBetweenVideosMs ?? 1500),
          maxTokensPerSession: Number(input.maxTokensPerSession ?? 40000),
          stopOnCaptcha: input.stopOnCaptcha !== false,
        });
        ctx.log('info', `已通过 Agent 核心启动自动驾驶会话: ${state.sessionId}`);
        return { started: true, state };
      },
    });
  }

  public createAndEnqueueTask(input: {
    title: string;
    kind: TaskKind;
    inputPayload?: Record<string, unknown>;
    maxAttempts?: number;
    tokenBudget?: number;
  }): AgentTask {
    const task = this.deps.db.createTask({
      title: input.title,
      kind: input.kind,
      inputPayload: input.inputPayload ?? {},
      maxAttempts: input.maxAttempts ?? 2,
      tokenBudget: input.tokenBudget ?? 20000,
    });
    this.deps.logger.info('agent-core', `已创建任务: ${task.title} (${task.kind})`, { kind: task.kind }, task.id);
    this.deps.hostAdapter?.onTaskUpdated?.(task);
    this.queue.push(task.id);
    this.drainQueue();
    return task;
  }

  public listTasks(limit = 100): AgentTask[] {
    return this.deps.db.listTasks(limit);
  }

  public getTask(id: string): AgentTask | null {
    return this.deps.db.getTask(id);
  }

  public pauseTask(id: string): AgentTask | null {
    const task = this.deps.db.getTask(id);
    if (!task) return null;
    if (task.status === 'pending' || task.status === 'running') {
      this.pausedIds.add(id);
      const updated = this.deps.db.updateTask(id, { status: 'paused' });
      this.deps.logger.info('agent-core', `已暂停任务: ${task.title}`, undefined, id);
      if (updated) this.deps.hostAdapter?.onTaskUpdated?.(updated);
      return updated;
    }
    return task;
  }

  public resumeTask(id: string): AgentTask | null {
    const task = this.deps.db.getTask(id);
    if (!task || task.status !== 'paused') return task;
    this.pausedIds.delete(id);
    const updated = this.deps.db.updateTask(id, { status: 'pending' });
    this.deps.logger.info('agent-core', `已恢复任务: ${task.title}`, undefined, id);
    if (updated) this.deps.hostAdapter?.onTaskUpdated?.(updated);
    if (!this.queue.includes(id)) {
      this.queue.push(id);
    }
    this.drainQueue();
    return updated;
  }

  public cancelTask(id: string): AgentTask | null {
    const task = this.deps.db.getTask(id);
    if (!task) return null;
    this.pausedIds.delete(id);
    const idx = this.queue.indexOf(id);
    if (idx >= 0) this.queue.splice(idx, 1);
    const controller = this.controllers.get(id);
    if (controller) {
      controller.abort();
      this.controllers.delete(id);
    }
    if (task.status !== 'completed' && task.status !== 'cancelled') {
      const updated = this.deps.db.updateTask(id, {
        status: 'cancelled',
        finishedAt: nowIso(),
        errorMessage: '任务已由用户取消',
      });
      this.deps.logger.info('agent-core', `已取消任务: ${task.title}`, undefined, id);
      if (updated) this.deps.hostAdapter?.onTaskUpdated?.(updated);
      return updated;
    }
    return task;
  }

  private findToolForKind(kind: TaskKind): AgentTool | undefined {
    for (const tool of this.tools.values()) {
      if (tool.kinds.includes(kind)) return tool;
    }
    return undefined;
  }

  private drainQueue(): void {
    const settings = this.deps.db.getAppSettings(this.deps.defaultUserDataDir);
    const maxConcurrent = Math.max(1, settings.maxConcurrentTasks);

    while (this.runningIds.size < maxConcurrent && this.queue.length > 0) {
      const nextId = this.queue.shift()!;
      if (this.pausedIds.has(nextId)) continue;
      const task = this.deps.db.getTask(nextId);
      if (!task || task.status === 'cancelled' || task.status === 'completed') continue;
      void this.executeTask(task.id);
    }
  }

  public async waitForIdle(): Promise<void> {
    while (this.runningIds.size > 0 || this.queue.some((id) => !this.pausedIds.has(id))) {
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  private async executeTask(taskId: string): Promise<void> {
    const task = this.deps.db.getTask(taskId);
    if (!task) return;
    const tool = this.findToolForKind(task.kind);
    if (!tool) {
      const failed = this.deps.db.updateTask(taskId, {
        status: 'failed',
        errorMessage: `未注册处理类型「${task.kind}」的工具`,
        finishedAt: nowIso(),
      });
      if (failed) this.deps.hostAdapter?.onTaskUpdated?.(failed);
      return;
    }

    this.runningIds.add(taskId);
    const controller = new AbortController();
    this.controllers.set(taskId, controller);

    try {
      let attempt = task.attempts;
      let lastError = '';

      while (attempt < task.maxAttempts) {
        if (controller.signal.aborted || this.pausedIds.has(taskId)) {
          return;
        }
        attempt += 1;
        const startedTask = this.deps.db.updateTask(taskId, {
          status: 'running',
          attempts: attempt,
          startedAt: task.startedAt ?? nowIso(),
          errorMessage: null,
        })!;
        this.deps.hostAdapter?.onTaskUpdated?.(startedTask);

        let tokensUsed = startedTask.tokensUsed;
        const ctx: ToolExecutionContext = {
          task: startedTask,
          signal: controller.signal,
          reportTokens: (tokens: number) => {
            tokensUsed += tokens;
            this.deps.db.updateTask(taskId, { tokensUsed });
          },
          log: (level, message, meta) => {
            this.deps.logger[level]('agent-core', message, meta, taskId);
          },
        };

        try {
          if (startedTask.tokenBudget > 0 && tokensUsed >= startedTask.tokenBudget) {
            throw new Error(`任务超出 Token 预算 (${tokensUsed} / ${startedTask.tokenBudget})`);
          }
          const output = await tool.execute(startedTask.inputPayload, ctx);
          if (controller.signal.aborted) return;
          const completed = this.deps.db.updateTask(taskId, {
            status: 'completed',
            outputPayload: output,
            tokensUsed,
            finishedAt: nowIso(),
            errorMessage: null,
          })!;
          this.deps.logger.info('agent-core', `任务已完成: ${completed.title}`, undefined, taskId);
          this.deps.hostAdapter?.onTaskUpdated?.(completed);
          return;
        } catch (err) {
          lastError = redactSecrets(err instanceof Error ? err.message : String(err));
          this.deps.logger.warn(
            'agent-core',
            `任务第 ${attempt}/${task.maxAttempts} 次尝试失败: ${lastError}`,
            undefined,
            taskId,
          );
          if (attempt < task.maxAttempts && !controller.signal.aborted) {
            await new Promise((r) => setTimeout(r, 150 * attempt));
          }
        }
      }

      if (!controller.signal.aborted && !this.pausedIds.has(taskId)) {
        const failed = this.deps.db.updateTask(taskId, {
          status: 'failed',
          errorMessage: lastError || '任务执行失败',
          finishedAt: nowIso(),
        })!;
        this.deps.hostAdapter?.onTaskUpdated?.(failed);
      }
    } finally {
      this.controllers.delete(taskId);
      this.runningIds.delete(taskId);
      this.drainQueue();
    }
  }
}
