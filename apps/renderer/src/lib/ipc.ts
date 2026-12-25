export interface IpcResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface DaFeiYuBridge {
  getDashboard(): Promise<IpcResult<any>>;
  getDiagnostics(): Promise<IpcResult<any>>;
  getSettings(): Promise<IpcResult<any>>;
  updateSettings(payload: unknown): Promise<IpcResult<any>>;

  listLogs(payload?: unknown): Promise<IpcResult<any[]>>;
  clearLogs(): Promise<IpcResult<{ cleared: boolean }>>;

  listTasks(): Promise<IpcResult<any[]>>;
  getTask(id: string): Promise<IpcResult<any>>;
  createTask(payload: unknown): Promise<IpcResult<any>>;
  pauseTask(id: string): Promise<IpcResult<any>>;
  resumeTask(id: string): Promise<IpcResult<any>>;
  cancelTask(id: string): Promise<IpcResult<any>>;

  listModels(): Promise<IpcResult<any[]>>;
  saveModel(payload: unknown): Promise<IpcResult<any>>;
  deleteModel(id: string): Promise<IpcResult<{ deleted: boolean }>>;
  testModel(payload: unknown): Promise<IpcResult<any>>;
  getUsageSummary(): Promise<IpcResult<any>>;

  listPersonas(): Promise<IpcResult<any[]>>;
  savePersona(payload: unknown): Promise<IpcResult<any>>;
  listInterests(): Promise<IpcResult<any[]>>;
  saveInterest(payload: unknown): Promise<IpcResult<any>>;
  deleteInterest(id: string): Promise<IpcResult<{ deleted: boolean }>>;
  listMemories(payload?: unknown): Promise<IpcResult<any[]>>;
  saveMemory(payload: unknown): Promise<IpcResult<any>>;
  deleteMemory(id: string): Promise<IpcResult<{ deleted: boolean }>>;

  listVideos(): Promise<IpcResult<any[]>>;
  listAnalyses(): Promise<IpcResult<any[]>>;
  listNotes(): Promise<IpcResult<any[]>>;
  saveNote(payload: unknown): Promise<IpcResult<any>>;
  deleteNote(id: string): Promise<IpcResult<{ deleted: boolean }>>;
  exportLibrary(payload: { target: 'notes' | 'analyses' | 'videos'; format: 'markdown' | 'csv' }): Promise<IpcResult<{ exported: boolean; filePath: string | null }>>;

  getBrowserStatus(): Promise<IpcResult<any>>;
  launchBrowser(): Promise<IpcResult<any>>;
  closeBrowser(): Promise<IpcResult<any>>;
  navigateBrowser(url: string): Promise<IpcResult<any>>;
  screenshotBrowser(): Promise<IpcResult<string>>;
  readBrowserPage(): Promise<IpcResult<any>>;
  getVideoStatus(): Promise<IpcResult<any>>;
  switchVideo(direction: 'next' | 'prev'): Promise<IpcResult<void>>;
  browserAction(action: unknown): Promise<IpcResult<void>>;

  getAutopilotStatus(): Promise<IpcResult<any>>;
  startAutopilot(config: unknown): Promise<IpcResult<any>>;
  pauseAutopilot(): Promise<IpcResult<any>>;
  resumeAutopilot(): Promise<IpcResult<any>>;
  stopAutopilot(): Promise<IpcResult<any>>;
  listAutopilotSessions(): Promise<IpcResult<any[]>>;
  onAutopilotUpdated(callback: (state: any) => void): () => void;

  onTaskUpdated(callback: (task: any) => void): () => void;
}

declare global {
  interface Window {
    dafeiyu?: DaFeiYuBridge;
  }
}

export function getBridge(): DaFeiYuBridge {
  if (!window.dafeiyu) {
    throw new Error('未检测到 Electron IPC 桥接对象，请在桌面客户端环境中运行。');
  }
  return window.dafeiyu;
}

export async function callIpc<T>(fn: (bridge: DaFeiYuBridge) => Promise<IpcResult<T>>): Promise<T> {
  const res = await fn(getBridge());
  if (!res.ok) {
    throw new Error(res.error || 'IPC 调用失败');
  }
  return res.data as T;
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-CN', { hour12: false });
}

export function statusBadgeClass(status: string): string {
  switch (status) {
    case 'completed':
      return 'badge badge-ok';
    case 'running':
      return 'badge badge-accent';
    case 'paused':
      return 'badge badge-warn';
    case 'failed':
    case 'cancelled':
      return 'badge badge-danger';
    default:
      return 'badge badge-muted';
  }
}

export function statusLabel(status: string): string {
  const map: Record<string, string> = {
    pending: '排队中',
    running: '执行中',
    paused: '已暂停',
    completed: '已完成',
    failed: '失败',
    cancelled: '已取消',
  };
  return map[status] ?? status;
}
