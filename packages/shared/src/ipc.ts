import { z } from 'zod';

export const IPC_CHANNELS = {
  APP_GET_DASHBOARD: 'app:get-dashboard',
  APP_GET_DIAGNOSTICS: 'app:get-diagnostics',
  APP_GET_SETTINGS: 'app:get-settings',
  APP_UPDATE_SETTINGS: 'app:update-settings',

  LOGS_LIST: 'logs:list',
  LOGS_CLEAR: 'logs:clear',

  TASK_LIST: 'task:list',
  TASK_GET: 'task:get',
  TASK_CREATE: 'task:create',
  TASK_PAUSE: 'task:pause',
  TASK_RESUME: 'task:resume',
  TASK_CANCEL: 'task:cancel',

  MODEL_LIST: 'model:list',
  MODEL_SAVE: 'model:save',
  MODEL_DELETE: 'model:delete',
  MODEL_TEST: 'model:test',
  MODEL_USAGE_SUMMARY: 'model:usage-summary',

  MEMORY_LIST_PERSONAS: 'memory:list-personas',
  MEMORY_SAVE_PERSONA: 'memory:save-persona',
  MEMORY_LIST_INTERESTS: 'memory:list-interests',
  MEMORY_SAVE_INTEREST: 'memory:save-interest',
  MEMORY_DELETE_INTEREST: 'memory:delete-interest',
  MEMORY_LIST_ITEMS: 'memory:list-items',
  MEMORY_SAVE_ITEM: 'memory:save-item',
  MEMORY_DELETE_ITEM: 'memory:delete-item',

  LIBRARY_LIST_VIDEOS: 'library:list-videos',
  LIBRARY_LIST_ANALYSES: 'library:list-analyses',
  LIBRARY_LIST_NOTES: 'library:list-notes',
  LIBRARY_SAVE_NOTE: 'library:save-note',
  LIBRARY_DELETE_NOTE: 'library:delete-note',
  LIBRARY_EXPORT: 'library:export',

  BROWSER_STATUS: 'browser:status',
  BROWSER_LAUNCH: 'browser:launch',
  BROWSER_CLOSE: 'browser:close',
  BROWSER_NAVIGATE: 'browser:navigate',
  BROWSER_SCREENSHOT: 'browser:screenshot',
  BROWSER_READ_PAGE: 'browser:read-page',
  BROWSER_VIDEO_STATUS: 'browser:video-status',
  BROWSER_SWITCH_VIDEO: 'browser:switch-video',
  BROWSER_ACTION: 'browser:action',

  AUTOPILOT_STATUS: 'autopilot:status',
  AUTOPILOT_START: 'autopilot:start',
  AUTOPILOT_PAUSE: 'autopilot:pause',
  AUTOPILOT_RESUME: 'autopilot:resume',
  AUTOPILOT_STOP: 'autopilot:stop',
  AUTOPILOT_SESSIONS: 'autopilot:sessions',
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];

const nonEmptyString = (max = 500) => z.string().trim().min(1).max(max);

export const TaskCreateSchema = z.object({
  title: nonEmptyString(120),
  kind: z.enum([
    'chat',
    'browser_check',
    'browser_navigate',
    'model_test',
    'douyin_autopilot',
    'video_learn',
    'system_diagnostic',
  ]),
  inputPayload: z.record(z.unknown()).default({}),
  maxAttempts: z.number().int().min(1).max(5).optional(),
  tokenBudget: z.number().int().min(0).max(500000).optional(),
});

export const IdSchema = z.object({
  id: nonEmptyString(128),
});

export const LogsListSchema = z.object({
  taskId: z.string().max(128).optional(),
  level: z.enum(['debug', 'info', 'warn', 'error']).optional(),
  limit: z.number().int().min(1).max(500).default(100),
});

export const ModelSaveSchema = z.object({
  id: z.string().max(128).optional(),
  name: nonEmptyString(80),
  provider: z.enum(['gemini', 'openai_compatible']),
  baseUrl: z
    .string()
    .trim()
    .url()
    .refine((u) => u.startsWith('https://') || u.startsWith('http://'), {
      message: 'API Base URL 必须使用 http:// 或 https://',
    }),
  modelName: nonEmptyString(120),
  supportsVision: z.boolean().default(false),
  inputPricePer1M: z.number().min(0).max(10000).default(0),
  outputPricePer1M: z.number().min(0).max(10000).default(0),
  apiKey: z.string().max(500).optional(),
  isDefault: z.boolean().default(false),
});

export const ModelTestSchema = z.object({
  id: nonEmptyString(128),
  checkVision: z.boolean().default(false),
});

export const PersonaSaveSchema = z.object({
  id: z.string().max(128).optional(),
  name: nonEmptyString(80),
  nickname: z.string().trim().max(60).default('大肥鱼'),
  bio: z.string().trim().max(500).default(''),
  tone: z.string().trim().max(200).default('冷静、好奇、简洁'),
  language: z.string().trim().max(40).default('zh-CN'),
  systemPrompt: z.string().trim().max(4000).default(''),
  isActive: z.boolean().default(true),
});

export const InterestSaveSchema = z.object({
  id: z.string().max(128).optional(),
  topic: nonEmptyString(80),
  weight: z.number().min(0).max(1).default(0.5),
  keywords: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  notes: z.string().trim().max(500).default(''),
});

export const MemoryItemSaveSchema = z.object({
  id: z.string().max(128).optional(),
  category: z.enum(['preference', 'fact', 'observation', 'learning', 'constraint']),
  title: nonEmptyString(120),
  content: nonEmptyString(4000),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  importance: z.number().int().min(1).max(5).default(3),
  sourceTaskId: z.string().max(128).nullable().optional(),
});

export const MemoryListSchema = z.object({
  category: z.enum(['preference', 'fact', 'observation', 'learning', 'constraint']).optional(),
  query: z.string().max(200).optional(),
  limit: z.number().int().min(1).max(200).default(100),
});

export const NoteSaveSchema = z.object({
  id: z.string().max(128).optional(),
  videoRecordId: z.string().max(128).nullable().optional(),
  title: nonEmptyString(120),
  content: nonEmptyString(10000),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
});

export const SettingsUpdateSchema = z.object({
  theme: z.enum(['light', 'dark', 'system']).optional(),
  preferredBrowser: z.enum(['edge', 'chrome']).optional(),
  browserUserDataDir: z.string().trim().max(500).optional(),
  browserHeadless: z.boolean().optional(),
  maxConcurrentTasks: z.number().int().min(1).max(5).optional(),
  dailyTokenBudget: z.number().int().min(0).max(10000000).optional(),
  defaultModelSlot: z
    .object({
      default: z.string().max(128).nullable().optional(),
      chat: z.string().max(128).nullable().optional(),
      vision: z.string().max(128).nullable().optional(),
      planning: z.string().max(128).nullable().optional(),
      summary: z.string().max(128).nullable().optional(),
    })
    .optional(),
  autoSaveLogs: z.boolean().optional(),
});

export const BrowserNavigateSchema = z.object({
  url: z
    .string()
    .trim()
    .url()
    .refine((u) => u.startsWith('https://') || u.startsWith('http://'), {
      message: '仅允许 http:// 或 https:// 协议导航',
    }),
});

export const BrowserSwitchVideoSchema = z.object({
  direction: z.enum(['next', 'prev']),
});

export const BrowserActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('click'),
    x: z.number().min(0).max(10000),
    y: z.number().min(0).max(10000),
  }),
  z.object({
    type: z.literal('key'),
    key: nonEmptyString(40),
  }),
  z.object({
    type: z.literal('scroll'),
    deltaY: z.number().min(-5000).max(5000),
  }),
  z.object({
    type: z.literal('type'),
    text: z.string().max(500),
  }),
]);

export const AutopilotConfigSchema = z.object({
  targetVideoCount: z.number().int().min(1).max(100).default(5),
  minWatchSec: z.number().int().min(1).max(300).default(6),
  maxWatchSec: z.number().int().min(2).max(600).default(20),
  captureFrames: z.boolean().default(true),
  autoSaveNotes: z.boolean().default(true),
  autoUpdateInterests: z.boolean().default(true),
  pauseBetweenVideosMs: z.number().int().min(300).max(30000).default(1500),
  maxTokensPerSession: z.number().int().min(500).max(500000).default(40000),
  stopOnCaptcha: z.boolean().default(true),
});

export const LibraryExportSchema = z.object({
  target: z.enum(['notes', 'analyses', 'videos']),
  format: z.enum(['markdown', 'csv']),
});
