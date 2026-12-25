export type TaskStatus =
  | 'pending'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type TaskKind =
  | 'chat'
  | 'browser_check'
  | 'browser_navigate'
  | 'model_test'
  | 'douyin_autopilot'
  | 'video_learn'
  | 'system_diagnostic';

export type ModelProvider = 'gemini' | 'openai_compatible';

export type ModelTaskSlot = 'default' | 'chat' | 'vision' | 'planning' | 'summary';

export interface PersonaCard {
  id: string;
  name: string;
  nickname: string;
  bio: string;
  tone: string;
  language: string;
  systemPrompt: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InterestProfile {
  id: string;
  topic: string;
  weight: number;
  keywords: string[];
  notes: string;
  updatedAt: string;
}

export type MemoryCategory = 'preference' | 'fact' | 'observation' | 'learning' | 'constraint';

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  tags: string[];
  importance: number;
  sourceTaskId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VideoRecord {
  id: string;
  platform: 'douyin';
  videoUrl: string;
  videoId: string | null;
  author: string;
  title: string;
  durationSec: number | null;
  watchedAt: string;
  status: 'watched' | 'analyzed' | 'skipped';
}

export interface VideoAnalysis {
  id: string;
  videoRecordId: string;
  modelConfigId: string | null;
  summary: string;
  keyPoints: string[];
  interestMatchScore: number | null;
  createdAt: string;
}

export interface LearningNote {
  id: string;
  videoRecordId: string | null;
  title: string;
  content: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AgentTask {
  id: string;
  title: string;
  kind: TaskKind;
  status: TaskStatus;
  inputPayload: Record<string, unknown>;
  outputPayload: Record<string, unknown> | null;
  errorMessage: string | null;
  attempts: number;
  maxAttempts: number;
  tokenBudget: number;
  tokensUsed: number;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  updatedAt: string;
}

export interface TaskLogEntry {
  id: string;
  taskId: string | null;
  level: 'debug' | 'info' | 'warn' | 'error';
  source: string;
  message: string;
  meta: Record<string, unknown> | null;
  createdAt: string;
}

export interface ModelConfig {
  id: string;
  name: string;
  provider: ModelProvider;
  baseUrl: string;
  modelName: string;
  supportsVision: boolean;
  inputPricePer1M: number;
  outputPricePer1M: number;
  hasApiKey: boolean;
  apiKeyHint: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ModelUsageRecord {
  id: string;
  taskId: string | null;
  modelConfigId: string | null;
  provider: ModelProvider;
  modelName: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  success: boolean;
  errorMessage: string | null;
  createdAt: string;
}

export interface AppSettings {
  theme: 'light' | 'dark' | 'system';
  preferredBrowser: 'edge' | 'chrome';
  browserUserDataDir: string;
  browserHeadless: boolean;
  maxConcurrentTasks: number;
  dailyTokenBudget: number;
  defaultModelSlot: Record<ModelTaskSlot, string | null>;
  autoSaveLogs: boolean;
  phase: 1;
}

export interface BrowserState {
  running: boolean;
  browserType: 'edge' | 'chrome' | null;
  executablePath: string | null;
  currentUrl: string;
  pageTitle: string;
  lastError: string | null;
  userDataDir: string;
  crashed: boolean;
}

export interface VideoPlaybackStatus {
  found: boolean;
  paused: boolean;
  ended: boolean;
  currentTime: number;
  duration: number;
  muted: boolean;
  srcPresent: boolean;
}

export interface PageElementSummary {
  url: string;
  title: string;
  headings: string[];
  buttons: string[];
  inputs: string[];
  videoCount: number;
  bodyTextPreview: string;
}

export interface DashboardSnapshot {
  appVersion: string;
  phase: number;
  dbReady: boolean;
  dbSchemaVersion: number;
  browser: BrowserState;
  counts: {
    personas: number;
    interests: number;
    memories: number;
    videos: number;
    notes: number;
    tasksTotal: number;
    tasksRunning: number;
    tasksCompleted: number;
    modelsConfigured: number;
  };
  usageToday: {
    totalTokens: number;
    dailyBudget: number;
    estimatedCostUsd: number;
    callCount: number;
  };
  recentTasks: AgentTask[];
  activePersona: PersonaCard | null;
}

export interface DiagnosticReport {
  timestamp: string;
  platform: string;
  arch: string;
  nodeVersion: string;
  electronVersion: string | null;
  memoryMb: {
    rss: number;
    heapUsed: number;
    heapTotal: number;
  };
  db: {
    ready: boolean;
    path: string;
    schemaVersion: number;
    sizeBytes: number;
  };
  browser: {
    edgePath: string | null;
    chromePath: string | null;
    running: boolean;
  };
  secureStorageAvailable: boolean;
  recentLogs: TaskLogEntry[];
}

export type AutopilotStatus =
  | 'idle'
  | 'running'
  | 'paused'
  | 'stopping'
  | 'completed'
  | 'stopped_by_user'
  | 'stopped_error';

export interface AutopilotConfig {
  targetVideoCount: number;
  minWatchSec: number;
  maxWatchSec: number;
  captureFrames: boolean;
  autoSaveNotes: boolean;
  autoUpdateInterests: boolean;
  pauseBetweenVideosMs: number;
  maxTokensPerSession: number;
  stopOnCaptcha: boolean;
}

export interface DouyinVideoMeta {
  videoUrl: string;
  videoId: string | null;
  author: string;
  title: string;
  durationSec: number | null;
  captionText: string;
}

export interface CaptchaCheckResult {
  blocked: boolean;
  reason: string | null;
}

export interface VideoAnalysisResult {
  summary: string;
  keyPoints: string[];
  interestMatchScore: number;
  matchedTopics: string[];
  worthNote: boolean;
  suggestedTags: string[];
  suggestedMemory: {
    title: string;
    content: string;
    importance: number;
  } | null;
}

export interface AutopilotSessionState {
  sessionId: string | null;
  status: AutopilotStatus;
  config: AutopilotConfig | null;
  videosWatched: number;
  analysesSaved: number;
  notesSaved: number;
  tokensUsed: number;
  currentVideoTitle: string;
  currentVideoUrl: string;
  blockedReason: string | null;
  lastError: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface AutopilotSessionRecord {
  id: string;
  status: AutopilotStatus;
  targetVideoCount: number;
  videosWatched: number;
  notesSaved: number;
  tokensUsed: number;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string | null;
}
