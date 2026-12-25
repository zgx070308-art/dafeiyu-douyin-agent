import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  APP_NAME,
  APP_VERSION,
  AutopilotConfigSchema,
  BrowserActionSchema,
  BrowserNavigateSchema,
  BrowserSwitchVideoSchema,
  IdSchema,
  InterestSaveSchema,
  IPC_CHANNELS,
  LibraryExportSchema,
  LogsListSchema,
  MemoryItemSaveSchema,
  MemoryListSchema,
  ModelSaveSchema,
  ModelTestSchema,
  NoteSaveSchema,
  PersonaSaveSchema,
  SettingsUpdateSchema,
  TaskCreateSchema,
  createLogger,
  redactSecrets,
  type AgentTask,
  type DashboardSnapshot,
  type DiagnosticReport,
} from '@dafeiyu/shared';
import { DaFeiYuDatabase } from '@dafeiyu/database';
import { MemoryService } from '@dafeiyu/memory';
import { ModelRouter } from '@dafeiyu/model-router';
import { BrowserEngine, detectInstalledBrowsers } from '@dafeiyu/browser-engine';
import {
  DouyinAutopilotController,
  exportAnalysesToCsv,
  exportAnalysesToMarkdown,
  exportNotesToCsv,
  exportNotesToMarkdown,
  exportVideosToCsv,
  exportVideosToMarkdown,
} from '@dafeiyu/douyin-learner';
import { AgentRuntime } from '@dafeiyu/agent-core';
import { autoUpdater } from 'electron-updater';
import { createDesktopCipher } from './safe-cipher';

let mainWindow: BrowserWindow | null = null;
let db: DaFeiYuDatabase | null = null;
let browserEngine: BrowserEngine | null = null;
let autopilot: DouyinAutopilotController | null = null;
let shuttingDown = false;

function resolveSqlWasmPath(): string {
  const unpacked = path.join(
    process.resourcesPath ?? '',
    'app.asar.unpacked',
    'node_modules',
    'sql.js',
    'dist',
    'sql-wasm.wasm',
  );
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('node:fs') as typeof import('node:fs');
    if (fs.existsSync(unpacked)) return unpacked;
  } catch {
    // fall through
  }
  return require.resolve('sql.js/dist/sql-wasm.wasm');
}

function registerValidatedHandler<TParsed, TOutput>(
  channel: string,
  schema: z.ZodType<TParsed, z.ZodTypeDef, unknown> | null,
  handler: (input: TParsed) => Promise<TOutput> | TOutput,
): void {
  ipcMain.handle(channel, async (_event, rawPayload: unknown) => {
    try {
      const parsed = schema ? schema.parse(rawPayload ?? {}) : (undefined as TParsed);
      const data = await handler(parsed);
      return { ok: true, data };
    } catch (err) {
      const message =
        err instanceof z.ZodError
          ? `参数校验失败: ${err.issues.map((i) => i.message).join('; ')}`
          : redactSecrets(err instanceof Error ? err.message : String(err));
      return { ok: false, error: message };
    }
  });
}

async function bootstrapServices(): Promise<void> {
  const userDataDir = app.getPath('userData');
  const dbPath = path.join(userDataDir, 'data', 'dafeiyu.sqlite');
  const browserProfileDir = path.join(userDataDir, 'edge-profile');

  db = new DaFeiYuDatabase({ filePath: dbPath, wasmPath: resolveSqlWasmPath() });
  await db.init();

  const logger = createLogger((entry) => {
    if (db?.isReady()) {
      db.insertLog(entry);
    }
  });
  logger.info('desktop', `${APP_NAME} v${APP_VERSION} 启动初始化完成`);

  const cipher = createDesktopCipher(userDataDir);
  const memory = new MemoryService(db);
  const modelRouter = new ModelRouter(db, cipher, logger);
  browserEngine = new BrowserEngine(browserProfileDir, logger);

  autopilot = new DouyinAutopilotController({
    db,
    memory,
    modelRouter,
    browser: browserEngine,
    logger,
    defaultUserDataDir: browserProfileDir,
    onStateChange: (state) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('autopilot:state-updated', state);
      }
    },
  });

  const runtime = new AgentRuntime({
    db,
    memory,
    modelRouter,
    browser: browserEngine,
    autopilot,
    logger,
    defaultUserDataDir: browserProfileDir,
    hostAdapter: {
      hostId: 'desktop-standalone',
      hostName: 'Windows Desktop Standalone Host',
      onTaskUpdated: (task: AgentTask) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('agent:task-updated', task);
        }
      },
    },
  });

  // ==== IPC Registrations (all validated with zod) ====
  registerValidatedHandler(IPC_CHANNELS.APP_GET_DASHBOARD, null, (): DashboardSnapshot => {
    const settings = db!.getAppSettings(browserProfileDir);
    const usage = db!.getUsageSummary();
    return {
      appVersion: APP_VERSION,
      phase: 1,
      dbReady: db!.isReady(),
      dbSchemaVersion: db!.getSchemaVersion(),
      browser: browserEngine!.getState(),
      counts: db!.getCounts(),
      usageToday: {
        totalTokens: usage.totalTokens,
        dailyBudget: settings.dailyTokenBudget,
        estimatedCostUsd: usage.estimatedCostUsd,
        callCount: usage.callCount,
      },
      recentTasks: runtime.listTasks(8),
      activePersona: memory.getActivePersona(),
    };
  });

  registerValidatedHandler(IPC_CHANNELS.APP_GET_DIAGNOSTICS, null, (): DiagnosticReport => {
    const mem = process.memoryUsage();
    const detected = detectInstalledBrowsers();
    return {
      timestamp: new Date().toISOString(),
      platform: process.platform,
      arch: process.arch,
      nodeVersion: process.version,
      electronVersion: process.versions.electron ?? null,
      memoryMb: {
        rss: Math.round(mem.rss / 1024 / 1024),
        heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
        heapTotal: Math.round(mem.heapTotal / 1024 / 1024),
      },
      db: {
        ready: db!.isReady(),
        path: db!.getPath(),
        schemaVersion: db!.getSchemaVersion(),
        sizeBytes: db!.getFileSizeBytes(),
      },
      browser: {
        edgePath: detected.edgePath,
        chromePath: detected.chromePath,
        running: browserEngine!.isRunning(),
      },
      secureStorageAvailable: cipher.isOsProtected,
      recentLogs: db!.listLogs({ limit: 40 }),
    };
  });

  registerValidatedHandler(IPC_CHANNELS.APP_GET_SETTINGS, null, () =>
    db!.getAppSettings(browserProfileDir),
  );

  registerValidatedHandler(IPC_CHANNELS.APP_UPDATE_SETTINGS, SettingsUpdateSchema, (patch) => {
    const current = db!.getAppSettings(browserProfileDir);
    const updated = {
      ...current,
      ...patch,
      defaultModelSlot: {
        ...current.defaultModelSlot,
        ...(patch.defaultModelSlot ?? {}),
      },
      phase: 1 as const,
    };
    db!.saveAppSettings(updated);
    logger.info('desktop', '已更新软件设置');
    return updated;
  });

  registerValidatedHandler(IPC_CHANNELS.LOGS_LIST, LogsListSchema, (filter) =>
    db!.listLogs(filter),
  );
  registerValidatedHandler(IPC_CHANNELS.LOGS_CLEAR, null, () => {
    db!.clearLogs();
    logger.info('desktop', '日志已清空');
    return { cleared: true };
  });

  registerValidatedHandler(IPC_CHANNELS.TASK_LIST, null, () => runtime.listTasks(100));
  registerValidatedHandler(IPC_CHANNELS.TASK_GET, IdSchema, ({ id }) => runtime.getTask(id));
  registerValidatedHandler(IPC_CHANNELS.TASK_CREATE, TaskCreateSchema, (payload) =>
    runtime.createAndEnqueueTask(payload),
  );
  registerValidatedHandler(IPC_CHANNELS.TASK_PAUSE, IdSchema, ({ id }) => runtime.pauseTask(id));
  registerValidatedHandler(IPC_CHANNELS.TASK_RESUME, IdSchema, ({ id }) => runtime.resumeTask(id));
  registerValidatedHandler(IPC_CHANNELS.TASK_CANCEL, IdSchema, ({ id }) => runtime.cancelTask(id));

  registerValidatedHandler(IPC_CHANNELS.MODEL_LIST, null, () => modelRouter.listModels());
  registerValidatedHandler(IPC_CHANNELS.MODEL_SAVE, ModelSaveSchema, (payload) =>
    modelRouter.saveModel(payload),
  );
  registerValidatedHandler(IPC_CHANNELS.MODEL_DELETE, IdSchema, ({ id }) => {
    modelRouter.deleteModel(id);
    return { deleted: true };
  });
  registerValidatedHandler(IPC_CHANNELS.MODEL_TEST, ModelTestSchema, ({ id, checkVision }) =>
    modelRouter.testModel(id, checkVision),
  );
  registerValidatedHandler(IPC_CHANNELS.MODEL_USAGE_SUMMARY, null, () => db!.getUsageSummary());

  registerValidatedHandler(IPC_CHANNELS.MEMORY_LIST_PERSONAS, null, () => memory.listPersonas());
  registerValidatedHandler(IPC_CHANNELS.MEMORY_SAVE_PERSONA, PersonaSaveSchema, (p) =>
    memory.savePersona(p),
  );
  registerValidatedHandler(IPC_CHANNELS.MEMORY_LIST_INTERESTS, null, () => memory.listInterests());
  registerValidatedHandler(IPC_CHANNELS.MEMORY_SAVE_INTEREST, InterestSaveSchema, (p) =>
    memory.saveInterest(p),
  );
  registerValidatedHandler(IPC_CHANNELS.MEMORY_DELETE_INTEREST, IdSchema, ({ id }) => {
    memory.deleteInterest(id);
    return { deleted: true };
  });
  registerValidatedHandler(IPC_CHANNELS.MEMORY_LIST_ITEMS, MemoryListSchema, (f) =>
    memory.listMemories(f),
  );
  registerValidatedHandler(IPC_CHANNELS.MEMORY_SAVE_ITEM, MemoryItemSaveSchema, (p) =>
    memory.saveMemory({ ...p, sourceTaskId: p.sourceTaskId ?? null }),
  );
  registerValidatedHandler(IPC_CHANNELS.MEMORY_DELETE_ITEM, IdSchema, ({ id }) => {
    memory.deleteMemory(id);
    return { deleted: true };
  });

  registerValidatedHandler(IPC_CHANNELS.LIBRARY_LIST_VIDEOS, null, () => db!.listVideoRecords(100));
  registerValidatedHandler(IPC_CHANNELS.LIBRARY_LIST_ANALYSES, null, () => db!.listVideoAnalyses(100));

  registerValidatedHandler(IPC_CHANNELS.AUTOPILOT_STATUS, null, () => autopilot!.getState());
  registerValidatedHandler(IPC_CHANNELS.AUTOPILOT_START, AutopilotConfigSchema, (cfg) =>
    autopilot!.start(cfg),
  );
  registerValidatedHandler(IPC_CHANNELS.AUTOPILOT_PAUSE, null, () => autopilot!.pause());
  registerValidatedHandler(IPC_CHANNELS.AUTOPILOT_RESUME, null, () => autopilot!.resume());
  registerValidatedHandler(IPC_CHANNELS.AUTOPILOT_STOP, null, () => autopilot!.stop());
  registerValidatedHandler(IPC_CHANNELS.AUTOPILOT_SESSIONS, null, () =>
    db!.listAutopilotSessions(30),
  );
  registerValidatedHandler(IPC_CHANNELS.LIBRARY_LIST_NOTES, null, () => db!.listLearningNotes(100));
  registerValidatedHandler(IPC_CHANNELS.LIBRARY_SAVE_NOTE, NoteSaveSchema, (p) =>
    db!.upsertLearningNote({ ...p, videoRecordId: p.videoRecordId ?? null }),
  );
  registerValidatedHandler(IPC_CHANNELS.LIBRARY_EXPORT, LibraryExportSchema, async ({ target, format }) => {
    const ext = format === 'markdown' ? 'md' : 'csv';
    const defaultName = `dafeiyu-${target}-${new Date().toISOString().slice(0, 10)}.${ext}`;
    const result = await dialog.showSaveDialog({
      title: '导出学习资料库',
      defaultPath: defaultName,
      filters: [
        format === 'markdown'
          ? { name: 'Markdown 文件', extensions: ['md'] }
          : { name: 'CSV 表格文件', extensions: ['csv'] },
      ],
    });
    if (result.canceled || !result.filePath) {
      return { exported: false, filePath: null };
    }
    let content = '';
    if (target === 'notes') {
      const notes = db!.listLearningNotes(1000);
      content = format === 'markdown' ? exportNotesToMarkdown(notes) : exportNotesToCsv(notes);
    } else if (target === 'analyses') {
      const analyses = db!.listVideoAnalyses(1000);
      content = format === 'markdown' ? exportAnalysesToMarkdown(analyses) : exportAnalysesToCsv(analyses);
    } else {
      const videos = db!.listVideoRecords(1000);
      content = format === 'markdown' ? exportVideosToMarkdown(videos) : exportVideosToCsv(videos);
    }
    fs.writeFileSync(result.filePath, content, 'utf8');
    logger.info('desktop', `已导出 ${target} (${format}) 至 ${result.filePath}`);
    return { exported: true, filePath: result.filePath };
  });

  registerValidatedHandler(IPC_CHANNELS.LIBRARY_DELETE_NOTE, IdSchema, ({ id }) => {
    db!.deleteLearningNote(id);
    return { deleted: true };
  });

  registerValidatedHandler(IPC_CHANNELS.BROWSER_STATUS, null, () => browserEngine!.getState());
  registerValidatedHandler(IPC_CHANNELS.BROWSER_LAUNCH, null, () => {
    const settings = db!.getAppSettings(browserProfileDir);
    return browserEngine!.launch({
      preferredBrowser: settings.preferredBrowser,
      userDataDir: settings.browserUserDataDir || browserProfileDir,
      headless: settings.browserHeadless,
      initialUrl: 'https://www.douyin.com',
    });
  });
  registerValidatedHandler(IPC_CHANNELS.BROWSER_CLOSE, null, () => browserEngine!.close());
  registerValidatedHandler(IPC_CHANNELS.BROWSER_NAVIGATE, BrowserNavigateSchema, ({ url }) =>
    browserEngine!.navigate(url),
  );
  registerValidatedHandler(IPC_CHANNELS.BROWSER_SCREENSHOT, null, () =>
    browserEngine!.screenshotPngBase64(),
  );
  registerValidatedHandler(IPC_CHANNELS.BROWSER_READ_PAGE, null, () =>
    browserEngine!.readPageSummary(),
  );
  registerValidatedHandler(IPC_CHANNELS.BROWSER_VIDEO_STATUS, null, () =>
    browserEngine!.checkVideoPlayback(),
  );
  registerValidatedHandler(IPC_CHANNELS.BROWSER_SWITCH_VIDEO, BrowserSwitchVideoSchema, ({ direction }) =>
    browserEngine!.switchVideo(direction),
  );
  registerValidatedHandler(IPC_CHANNELS.BROWSER_ACTION, BrowserActionSchema, (action) =>
    browserEngine!.performAction(action),
  );
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    title: APP_NAME,
    backgroundColor: '#0f1218',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    const rendererIndex = path.join(__dirname, '../../renderer/dist/index.html');
    void mainWindow.loadFile(rendererIndex);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function gracefulShutdown(): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  try {
    await autopilot?.stop();
  } catch {
    // ignore
  }
  try {
    if (browserEngine?.isRunning()) {
      await browserEngine.close();
    }
  } catch {
    // ignore
  }
  try {
    db?.close();
  } catch {
    // ignore
  }
}

process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', redactSecrets(err.message));
  try {
    db?.persist();
  } catch {
    // ignore
  }
});

process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', redactSecrets(String(reason)));
});

app.whenReady().then(async () => {
  await bootstrapServices();
  createWindow();

  if (app.isPackaged) {
    autoUpdater.on('update-available', (info) => {
      console.info('[updater] update available:', info.version);
    });
    autoUpdater.on('update-downloaded', (info) => {
      console.info('[updater] update downloaded:', info.version);
    });
    autoUpdater.on('error', (err) => {
      console.warn('[updater]', err instanceof Error ? err.message : String(err));
    });
    autoUpdater.checkForUpdatesAndNotify().catch((err) => {
      console.warn('[updater]', err instanceof Error ? err.message : String(err));
    });
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  void gracefulShutdown();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    void gracefulShutdown().finally(() => app.quit());
  }
});
