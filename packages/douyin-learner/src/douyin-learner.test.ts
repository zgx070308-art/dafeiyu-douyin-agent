import { describe, it, expect, vi } from 'vitest';
import { DaFeiYuDatabase } from '@dafeiyu/database';
import { MemoryService } from '@dafeiyu/memory';
import { createLocalAesCipher, ModelRouter } from '@dafeiyu/model-router';
import { createLogger } from '@dafeiyu/shared';
import { parseAnalysisJson, computeInterestDelta } from './analyzer';
import { exportNotesToCsv, exportNotesToMarkdown } from './export';
import { DouyinAutopilotController } from './autopilot';

describe('@dafeiyu/douyin-learner', () => {
  it('parses fenced JSON analysis output and clamps score', () => {
    const raw = '```json\n{"summary":"讲解 Agent 架构","keyPoints":["模块解耦","状态机"],"interestMatchScore":1.4,"matchedTopics":["AI"],"worthNote":true,"suggestedTags":["Agent"]}\n```';
    const parsed = parseAnalysisJson(raw);
    expect(parsed.interestMatchScore).toBe(1);
    expect(parsed.worthNote).toBe(true);
    expect(parsed.keyPoints).toEqual(['模块解耦', '状态机']);
    expect(computeInterestDelta(0.9)).toBe(0.03);
    expect(computeInterestDelta(0.1)).toBe(-0.01);
  });

  it('runs a full autopilot cycle saving video record, analysis, note, and updating interest weight', async () => {
    const db = new DaFeiYuDatabase({ filePath: ':memory:' });
    await db.init();
    const logger = createLogger((e) => db.insertLog(e));
    const memory = new MemoryService(db);
    memory.saveInterest({
      topic: 'AI Agent',
      weight: 0.6,
      keywords: ['Agent'],
      notes: '',
    });

    const mockFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                summary: '演示了独立桌面 Agent 的架构分层',
                keyPoints: ['无 UI 运行核心', '安全 IPC'],
                interestMatchScore: 0.9,
                matchedTopics: ['AI Agent'],
                worthNote: true,
                suggestedTags: ['AI', 'Electron'],
                suggestedMemory: { title: '桌面 Agent 要点', content: '核心与 UI 应分离', importance: 4 },
              }),
            },
          },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 80, total_tokens: 180 },
      }),
    })) as unknown as typeof fetch;

    const modelRouter = new ModelRouter(db, createLocalAesCipher(), logger, mockFetch);
    modelRouter.saveModel({
      name: 'Test Vision',
      provider: 'openai_compatible',
      baseUrl: 'https://api.example.com',
      modelName: 'gpt-4o-mini',
      supportsVision: true,
      inputPricePer1M: 0,
      outputPricePer1M: 0,
      apiKey: 'sk-test-autopilot-12345678',
      isDefault: true,
    });

    const fakeBrowser = {
      isRunning: () => true,
      detectCaptchaOrLoginWall: async () => ({ blocked: false, reason: null }),
      extractDouyinVideoMeta: async () => ({
        videoUrl: 'https://www.douyin.com/video/1234567890',
        videoId: '1234567890',
        author: '技术博主',
        title: 'AI Agent 架构拆解',
        durationSec: 1,
        captionText: '今天聊聊独立桌面 Agent',
      }),
      captureVideoFrameBase64: async () => 'iVBORw0KGgo=',
      switchVideo: vi.fn(async () => undefined),
    };

    const controller = new DouyinAutopilotController({
      db,
      memory,
      modelRouter,
      browser: fakeBrowser as any,
      logger,
      defaultUserDataDir: '/tmp/test-ap',
    });

    controller.start({
      targetVideoCount: 1,
      minWatchSec: 1,
      maxWatchSec: 1,
      captureFrames: true,
      autoSaveNotes: true,
      autoUpdateInterests: true,
      pauseBetweenVideosMs: 10,
      maxTokensPerSession: 5000,
      stopOnCaptcha: true,
    });

    // wait for completion
    for (let i = 0; i < 40; i++) {
      if (controller.getState().status === 'completed') break;
      await new Promise((r) => setTimeout(r, 100));
    }

    const st = controller.getState();
    expect(st.status).toBe('completed');
    expect(st.videosWatched).toBe(1);
    expect(st.analysesSaved).toBe(1);
    expect(st.notesSaved).toBe(1);
    expect(st.tokensUsed).toBe(180);

    expect(db.listVideoRecords().length).toBe(1);
    expect(db.listVideoAnalyses().length).toBe(1);
    expect(db.listLearningNotes().length).toBe(1);
    expect(memory.listMemories().length).toBe(1);
    expect(memory.listInterests()[0].weight).toBeCloseTo(0.63, 2);
    db.close();
  });
});

describe('library exporters', () => {
  it('exports Markdown and RFC4180 UTF-8 BOM CSV with escaped quotes/commas', () => {
    const notes = [
      {
        id: 'n1',
        videoRecordId: null,
        title: 'AI, "Agent" 笔记',
        content: '第一行\n第二行',
        tags: ['AI', 'Electron'],
        createdAt: '2026-12-25T00:00:00.000Z',
        updatedAt: '2026-12-25T00:00:00.000Z',
      },
    ];
    const md = exportNotesToMarkdown(notes);
    expect(md).toContain('# 大肥鱼 Douyin Agent');
    expect(md).toContain('AI, "Agent" 笔记');

    const csv = exportNotesToCsv(notes);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"AI, ""Agent"" 笔记"');
  });
});
