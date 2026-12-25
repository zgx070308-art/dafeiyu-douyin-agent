import { contextBridge, ipcRenderer } from 'electron';

// Inlined intentionally so preload stays 100% compatible with Electron sandbox: true
// (sandboxed preload scripts can only require built-in 'electron').
const IPC_CHANNELS = {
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

function invoke<T = unknown>(channel: string, payload?: unknown): Promise<T> {
  return ipcRenderer.invoke(channel, payload) as Promise<T>;
}

const api = {
  getDashboard: () => invoke(IPC_CHANNELS.APP_GET_DASHBOARD),
  getDiagnostics: () => invoke(IPC_CHANNELS.APP_GET_DIAGNOSTICS),
  getSettings: () => invoke(IPC_CHANNELS.APP_GET_SETTINGS),
  updateSettings: (payload: unknown) => invoke(IPC_CHANNELS.APP_UPDATE_SETTINGS, payload),

  listLogs: (payload?: unknown) => invoke(IPC_CHANNELS.LOGS_LIST, payload),
  clearLogs: () => invoke(IPC_CHANNELS.LOGS_CLEAR),

  listTasks: () => invoke(IPC_CHANNELS.TASK_LIST),
  getTask: (id: string) => invoke(IPC_CHANNELS.TASK_GET, { id }),
  createTask: (payload: unknown) => invoke(IPC_CHANNELS.TASK_CREATE, payload),
  pauseTask: (id: string) => invoke(IPC_CHANNELS.TASK_PAUSE, { id }),
  resumeTask: (id: string) => invoke(IPC_CHANNELS.TASK_RESUME, { id }),
  cancelTask: (id: string) => invoke(IPC_CHANNELS.TASK_CANCEL, { id }),

  listModels: () => invoke(IPC_CHANNELS.MODEL_LIST),
  saveModel: (payload: unknown) => invoke(IPC_CHANNELS.MODEL_SAVE, payload),
  deleteModel: (id: string) => invoke(IPC_CHANNELS.MODEL_DELETE, { id }),
  testModel: (payload: unknown) => invoke(IPC_CHANNELS.MODEL_TEST, payload),
  getUsageSummary: () => invoke(IPC_CHANNELS.MODEL_USAGE_SUMMARY),

  listPersonas: () => invoke(IPC_CHANNELS.MEMORY_LIST_PERSONAS),
  savePersona: (payload: unknown) => invoke(IPC_CHANNELS.MEMORY_SAVE_PERSONA, payload),
  listInterests: () => invoke(IPC_CHANNELS.MEMORY_LIST_INTERESTS),
  saveInterest: (payload: unknown) => invoke(IPC_CHANNELS.MEMORY_SAVE_INTEREST, payload),
  deleteInterest: (id: string) => invoke(IPC_CHANNELS.MEMORY_DELETE_INTEREST, { id }),
  listMemories: (payload?: unknown) => invoke(IPC_CHANNELS.MEMORY_LIST_ITEMS, payload),
  saveMemory: (payload: unknown) => invoke(IPC_CHANNELS.MEMORY_SAVE_ITEM, payload),
  deleteMemory: (id: string) => invoke(IPC_CHANNELS.MEMORY_DELETE_ITEM, { id }),

  listVideos: () => invoke(IPC_CHANNELS.LIBRARY_LIST_VIDEOS),
  listAnalyses: () => invoke(IPC_CHANNELS.LIBRARY_LIST_ANALYSES),
  listNotes: () => invoke(IPC_CHANNELS.LIBRARY_LIST_NOTES),
  saveNote: (payload: unknown) => invoke(IPC_CHANNELS.LIBRARY_SAVE_NOTE, payload),
  deleteNote: (id: string) => invoke(IPC_CHANNELS.LIBRARY_DELETE_NOTE, { id }),
  exportLibrary: (payload: unknown) => invoke(IPC_CHANNELS.LIBRARY_EXPORT, payload),

  getBrowserStatus: () => invoke(IPC_CHANNELS.BROWSER_STATUS),
  launchBrowser: () => invoke(IPC_CHANNELS.BROWSER_LAUNCH),
  closeBrowser: () => invoke(IPC_CHANNELS.BROWSER_CLOSE),
  navigateBrowser: (url: string) => invoke(IPC_CHANNELS.BROWSER_NAVIGATE, { url }),
  screenshotBrowser: () => invoke(IPC_CHANNELS.BROWSER_SCREENSHOT),
  readBrowserPage: () => invoke(IPC_CHANNELS.BROWSER_READ_PAGE),
  getVideoStatus: () => invoke(IPC_CHANNELS.BROWSER_VIDEO_STATUS),
  switchVideo: (direction: 'next' | 'prev') => invoke(IPC_CHANNELS.BROWSER_SWITCH_VIDEO, { direction }),
  browserAction: (action: unknown) => invoke(IPC_CHANNELS.BROWSER_ACTION, action),

  getAutopilotStatus: () => invoke(IPC_CHANNELS.AUTOPILOT_STATUS),
  startAutopilot: (config: unknown) => invoke(IPC_CHANNELS.AUTOPILOT_START, config),
  pauseAutopilot: () => invoke(IPC_CHANNELS.AUTOPILOT_PAUSE),
  resumeAutopilot: () => invoke(IPC_CHANNELS.AUTOPILOT_RESUME),
  stopAutopilot: () => invoke(IPC_CHANNELS.AUTOPILOT_STOP),
  listAutopilotSessions: () => invoke(IPC_CHANNELS.AUTOPILOT_SESSIONS),

  onAutopilotUpdated: (callback: (state: unknown) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, state: unknown) => callback(state);
    ipcRenderer.on('autopilot:state-updated', handler);
    return () => ipcRenderer.removeListener('autopilot:state-updated', handler);
  },

  onTaskUpdated: (callback: (task: unknown) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, task: unknown) => callback(task);
    ipcRenderer.on('agent:task-updated', handler);
    return () => ipcRenderer.removeListener('agent:task-updated', handler);
  },
};

contextBridge.exposeInMainWorld('dafeiyu', api);
