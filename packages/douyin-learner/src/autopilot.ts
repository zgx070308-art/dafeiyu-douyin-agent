import type { DaFeiYuDatabase } from '@dafeiyu/database';
import type { MemoryService } from '@dafeiyu/memory';
import type { ModelRouter } from '@dafeiyu/model-router';
import type { BrowserEngine } from '@dafeiyu/browser-engine';
import {
  nowIso,
  redactSecrets,
  type AppLogger,
  type AutopilotConfig,
  type AutopilotSessionState,
} from '@dafeiyu/shared';
import {
  buildVideoAnalysisPrompt,
  computeInterestDelta,
  parseAnalysisJson,
} from './analyzer';

export interface AutopilotDeps {
  db: DaFeiYuDatabase;
  memory: MemoryService;
  modelRouter: ModelRouter;
  browser: BrowserEngine;
  logger: AppLogger;
  defaultUserDataDir: string;
  onStateChange?(state: AutopilotSessionState): void;
}

const INITIAL_STATE: AutopilotSessionState = {
  sessionId: null,
  status: 'idle',
  config: null,
  videosWatched: 0,
  analysesSaved: 0,
  notesSaved: 0,
  tokensUsed: 0,
  currentVideoTitle: '',
  currentVideoUrl: '',
  blockedReason: null,
  lastError: null,
  startedAt: null,
  finishedAt: null,
};

export class DouyinAutopilotController {
  private state: AutopilotSessionState = { ...INITIAL_STATE };
  private abortController: AbortController | null = null;
  private pauseRequested = false;
  private loopPromise: Promise<void> | null = null;

  constructor(private readonly deps: AutopilotDeps) {}

  public getState(): AutopilotSessionState {
    return { ...this.state };
  }

  private emit(): void {
    this.deps.onStateChange?.(this.getState());
  }

  public start(config: AutopilotConfig): AutopilotSessionState {
    if (this.state.status === 'running' || this.state.status === 'paused') {
      throw new Error('自动驾驶会话已在运行中，请先停止当前会话。');
    }
    if (!this.deps.browser.isRunning()) {
      throw new Error('请先启动专用 Edge 浏览器并确认已打开抖音页面。');
    }

    const session = this.deps.db.createAutopilotSession(config.targetVideoCount);
    this.abortController = new AbortController();
    this.pauseRequested = false;
    this.state = {
      sessionId: session.id,
      status: 'running',
      config: {
        ...config,
        maxWatchSec: Math.max(config.minWatchSec, config.maxWatchSec),
      },
      videosWatched: 0,
      analysesSaved: 0,
      notesSaved: 0,
      tokensUsed: 0,
      currentVideoTitle: '',
      currentVideoUrl: '',
      blockedReason: null,
      lastError: null,
      startedAt: session.startedAt,
      finishedAt: null,
    };
    this.deps.logger.info('douyin-learner', `启动抖音自动驾驶会话 (${config.targetVideoCount} 个视频)`);
    this.emit();

    this.loopPromise = this.runLoop(this.state.config!, this.abortController.signal);
    return this.getState();
  }

  public pause(): AutopilotSessionState {
    if (this.state.status === 'running') {
      this.pauseRequested = true;
      this.state.status = 'paused';
      if (this.state.sessionId) {
        this.deps.db.updateAutopilotSession(this.state.sessionId, { status: 'paused' });
      }
      this.deps.logger.info('douyin-learner', '自动驾驶已暂停');
      this.emit();
    }
    return this.getState();
  }

  public resume(): AutopilotSessionState {
    if (this.state.status === 'paused') {
      this.pauseRequested = false;
      this.state.blockedReason = null;
      this.state.status = 'running';
      if (this.state.sessionId) {
        this.deps.db.updateAutopilotSession(this.state.sessionId, { status: 'running' });
      }
      this.deps.logger.info('douyin-learner', '自动驾驶已恢复');
      this.emit();
    }
    return this.getState();
  }

  public async stop(): Promise<AutopilotSessionState> {
    if (this.state.status === 'running' || this.state.status === 'paused') {
      this.pauseRequested = false;
      this.state.status = 'stopping';
      this.emit();
      this.abortController?.abort();
      if (this.loopPromise) {
        await this.loopPromise.catch(() => undefined);
      }
    }
    return this.getState();
  }

  private async sleepAbortable(ms: number, signal: AbortSignal): Promise<void> {
    if (ms <= 0 || signal.aborted) return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(timer);
        resolve();
      };
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  private async waitWhilePaused(signal: AbortSignal): Promise<void> {
    while (this.pauseRequested && !signal.aborted) {
      await this.sleepAbortable(250, signal);
    }
  }

  private async runLoop(config: AutopilotConfig, signal: AbortSignal): Promise<void> {
    const sessionId = this.state.sessionId!;
    const settings = this.deps.db.getAppSettings(this.deps.defaultUserDataDir);

    try {
      for (let i = 0; i < config.targetVideoCount; i++) {
        await this.waitWhilePaused(signal);
        if (signal.aborted) break;

        if (!this.deps.browser.isRunning()) {
          throw new Error('浏览器已关闭或异常断开，自动驾驶已停止。');
        }

        if (this.state.tokensUsed >= config.maxTokensPerSession) {
          this.deps.logger.warn(
            'douyin-learner',
            `已达到本次会话 Token 预算上限 (${this.state.tokensUsed}/${config.maxTokensPerSession})，安全停止`,
          );
          break;
        }

        // 1. Captcha / login wall safety check
        const captcha = await this.deps.browser.detectCaptchaOrLoginWall();
        if (captcha.blocked && config.stopOnCaptcha) {
          this.pauseRequested = true;
          this.state.status = 'paused';
          this.state.blockedReason = captcha.reason;
          this.deps.db.updateAutopilotSession(sessionId, {
            status: 'paused',
            errorMessage: captcha.reason,
          });
          this.deps.logger.warn('douyin-learner', captcha.reason ?? '检测到验证弹窗，已暂停');
          this.emit();
          await this.waitWhilePaused(signal);
          if (signal.aborted) break;
        }

        // 2. Read real Douyin video metadata
        const meta = await this.deps.browser.extractDouyinVideoMeta();
        this.state.currentVideoTitle = meta.title;
        this.state.currentVideoUrl = meta.videoUrl;
        this.emit();

        const record = this.deps.db.insertVideoRecord({
          platform: 'douyin',
          videoUrl: meta.videoUrl,
          videoId: meta.videoId,
          author: meta.author,
          title: meta.title || '（无标题）',
          durationSec: meta.durationSec,
          watchedAt: nowIso(),
          status: 'watched',
        });
        this.state.videosWatched += 1;

        // 3. Watch bounded duration
        const watchSec =
          meta.durationSec && meta.durationSec > 0
            ? Math.min(config.maxWatchSec, Math.max(config.minWatchSec, meta.durationSec))
            : config.minWatchSec;
        await this.sleepAbortable(watchSec * 1000, signal);
        if (signal.aborted) break;

        // 4. Optional PNG frame capture
        let frameBase64: string | undefined;
        if (config.captureFrames) {
          try {
            frameBase64 = await this.deps.browser.captureVideoFrameBase64();
          } catch (err) {
            this.deps.logger.warn(
              'douyin-learner',
              `视频帧截图失败，将仅基于文本元数据调用模型: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        }

        // 5. Analyze via configured ModelRouter
        const interests = this.deps.memory.listInterests();
        const prompt = buildVideoAnalysisPrompt(meta, interests, Boolean(frameBase64));
        const systemPrompt = this.deps.memory.buildSystemContext(6);

        const chatRes = await this.deps.modelRouter.chat(
          {
            slot: frameBase64 ? 'vision' : 'summary',
            systemPrompt,
            prompt,
            imageBase64Png: frameBase64,
            maxOutputTokens: 800,
            dailyBudgetTokens: settings.dailyTokenBudget,
          },
          settings.defaultModelSlot,
        );

        this.state.tokensUsed += chatRes.totalTokens;
        const analysis = parseAnalysisJson(chatRes.text);

        this.deps.db.insertVideoAnalysis({
          videoRecordId: record.id,
          modelConfigId: null,
          summary: analysis.summary,
          keyPoints: analysis.keyPoints,
          interestMatchScore: analysis.interestMatchScore,
        });
        this.deps.db.updateVideoRecordStatus(record.id, 'analyzed');
        this.state.analysesSaved += 1;

        // 6. Optional learning note
        if (config.autoSaveNotes && analysis.worthNote) {
          const noteBody = [
            `作者：${meta.author || '未知'}`,
            `链接：${meta.videoUrl}`,
            `兴趣匹配度：${analysis.interestMatchScore.toFixed(2)}`,
            '',
            `摘要：${analysis.summary}`,
            ...(analysis.keyPoints.length > 0
              ? ['', '要点：', ...analysis.keyPoints.map((p) => `- ${p}`)]
              : []),
          ].join('\n');

          this.deps.db.upsertLearningNote({
            videoRecordId: record.id,
            title: (meta.title || '抖音学习笔记').slice(0, 100),
            content: noteBody,
            tags: analysis.suggestedTags,
          });
          this.state.notesSaved += 1;
        }

        // 7. Optional memory suggestion
        if (analysis.suggestedMemory) {
          this.deps.memory.saveMemory({
            category: 'learning',
            title: analysis.suggestedMemory.title,
            content: analysis.suggestedMemory.content,
            tags: analysis.suggestedTags,
            importance: analysis.suggestedMemory.importance,
            sourceTaskId: null,
          });
        }

        // 8. Optional interest weight adjustment
        if (config.autoUpdateInterests && analysis.matchedTopics.length > 0) {
          const delta = computeInterestDelta(analysis.interestMatchScore);
          if (delta !== 0) {
            for (const topic of analysis.matchedTopics) {
              this.deps.db.adjustInterestWeight(topic, delta);
            }
          }
        }

        this.deps.db.updateAutopilotSession(sessionId, {
          videosWatched: this.state.videosWatched,
          notesSaved: this.state.notesSaved,
          tokensUsed: this.state.tokensUsed,
        });
        this.emit();

        // 9. Switch to next video if more remain
        if (i < config.targetVideoCount - 1) {
          await this.deps.browser.switchVideo('next');
          await this.sleepAbortable(config.pauseBetweenVideosMs, signal);
        }
      }

      const finalStatus = signal.aborted ? 'stopped_by_user' : 'completed';
      this.state.status = finalStatus;
      this.state.finishedAt = nowIso();
      this.deps.db.updateAutopilotSession(sessionId, {
        status: finalStatus,
        videosWatched: this.state.videosWatched,
        notesSaved: this.state.notesSaved,
        tokensUsed: this.state.tokensUsed,
        finishedAt: this.state.finishedAt,
      });
      this.deps.logger.info(
        'douyin-learner',
        `自动驾驶会话结束 (${finalStatus}) · 观看 ${this.state.videosWatched} · 笔记 ${this.state.notesSaved} · Token ${this.state.tokensUsed}`,
      );
      this.emit();
    } catch (err) {
      const msg = redactSecrets(err instanceof Error ? err.message : String(err));
      this.state.status = 'stopped_error';
      this.state.lastError = msg;
      this.state.finishedAt = nowIso();
      this.deps.db.updateAutopilotSession(sessionId, {
        status: 'stopped_error',
        videosWatched: this.state.videosWatched,
        notesSaved: this.state.notesSaved,
        tokensUsed: this.state.tokensUsed,
        errorMessage: msg,
        finishedAt: this.state.finishedAt,
      });
      this.deps.logger.error('douyin-learner', `自动驾驶异常停止: ${msg}`);
      this.emit();
    } finally {
      this.abortController = null;
      this.loopPromise = null;
    }
  }
}
