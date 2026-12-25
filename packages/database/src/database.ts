import initSqlJs, { type Database as SqlJsDatabase, type SqlValue } from 'sql.js';
import fs from 'node:fs';
import path from 'node:path';
import {
  createId,
  nowIso,
  todayDatePrefix,
  type AgentTask,
  type AutopilotSessionRecord,
  type AutopilotStatus,
  type AppSettings,
  type InterestProfile,
  type LearningNote,
  type MemoryCategory,
  type MemoryItem,
  type ModelConfig,
  type ModelProvider,
  type ModelUsageRecord,
  type PersonaCard,
  type TaskKind,
  type TaskLogEntry,
  type TaskStatus,
  type VideoAnalysis,
  type VideoRecord,
} from '@dafeiyu/shared';
import { MIGRATIONS } from './migrations';

export interface StoredModelConfigRow extends ModelConfig {
  apiKeyEncrypted: string;
}

export interface DatabaseOptions {
  filePath: string; // ':memory:' allowed for unit tests
  wasmPath?: string;
}

export class DaFeiYuDatabase {
  private db: SqlJsDatabase | null = null;
  private readonly filePath: string;
  private readonly wasmPath?: string;
  private schemaVersion = 0;
  private closed = false;

  constructor(options: DatabaseOptions) {
    this.filePath = options.filePath;
    this.wasmPath = options.wasmPath;
  }

  public getPath(): string {
    return this.filePath;
  }

  public getSchemaVersion(): number {
    return this.schemaVersion;
  }

  public isReady(): boolean {
    return this.db !== null && !this.closed;
  }

  public getFileSizeBytes(): number {
    if (this.filePath === ':memory:') return 0;
    try {
      return fs.statSync(this.filePath).size;
    } catch {
      return 0;
    }
  }

  public async init(): Promise<void> {
    if (this.db) return;

    const SQL = await initSqlJs(
      this.wasmPath
        ? { locateFile: () => this.wasmPath as string }
        : undefined,
    );

    if (this.filePath !== ':memory:') {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      if (fs.existsSync(this.filePath)) {
        const bytes = fs.readFileSync(this.filePath);
        try {
          this.db = new SQL.Database(bytes);
        } catch {
          // Attempt recovery from .bak without overwriting user data blindly
          const bakPath = `${this.filePath}.bak`;
          if (fs.existsSync(bakPath)) {
            const bakBytes = fs.readFileSync(bakPath);
            this.db = new SQL.Database(bakBytes);
          } else {
            const corruptPath = `${this.filePath}.corrupt-${Date.now()}`;
            fs.copyFileSync(this.filePath, corruptPath);
            throw new Error(`数据库文件损坏，已备份至 ${corruptPath}`);
          }
        }
      } else {
        this.db = new SQL.Database();
      }
    } else {
      this.db = new SQL.Database();
    }

    this.db.run('PRAGMA foreign_keys = ON;');
    this.runMigrations();
    this.ensureDefaultPersona();
    this.persist();
  }

  private requireDb(): SqlJsDatabase {
    if (!this.db || this.closed) {
      throw new Error('数据库尚未初始化或已关闭');
    }
    return this.db;
  }

  private runMigrations(): void {
    const db = this.requireDb();
    db.run(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    `);

    const appliedRows = this.queryAll<{ version: number }>(
      'SELECT version FROM schema_migrations ORDER BY version ASC',
    );
    const applied = new Set(appliedRows.map((r) => r.version));

    const pending = MIGRATIONS.filter((m) => !applied.has(m.version));
    if (pending.length > 0 && this.filePath !== ':memory:' && fs.existsSync(this.filePath)) {
      fs.copyFileSync(this.filePath, `${this.filePath}.bak`);
    }

    for (const migration of pending) {
      db.run('BEGIN TRANSACTION;');
      try {
        db.run(migration.sql);
        db.run(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          [migration.version, migration.name, nowIso()],
        );
        db.run('COMMIT;');
      } catch (err) {
        db.run('ROLLBACK;');
        throw err;
      }
    }

    const latest = this.queryOne<{ max_version: number | null }>(
      'SELECT MAX(version) as max_version FROM schema_migrations',
    );
    this.schemaVersion = latest?.max_version ?? 0;
  }

  private ensureDefaultPersona(): void {
    const count = this.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM personas');
    if ((count?.cnt ?? 0) === 0) {
      const ts = nowIso();
      this.execute(
        `INSERT INTO personas (id, name, nickname, bio, tone, language, system_prompt, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          createId('persona'),
          '大肥鱼 · 默认人格',
          '大肥鱼',
          '独立运行的桌面 AI Agent，擅长整理信息、记录观察与温和理性地总结学习内容。',
          '冷静、好奇、简洁、诚实',
          'zh-CN',
          '你是「大肥鱼」，一个独立运行在 Windows 桌面端的 AI Agent。请用清晰、简洁、真诚的中文回复，不编造不存在的事实或结果。',
          ts,
          ts,
        ],
      );
    }
  }

  /** Atomic write via temp file + fsync + rename to protect data on crash */
  public persist(): void {
    if (!this.db || this.closed || this.filePath === ':memory:') return;
    const data = this.db.export();
    const tmpPath = `${this.filePath}.tmp`;
    const fd = fs.openSync(tmpPath, 'w');
    try {
      fs.writeFileSync(fd, Buffer.from(data));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpPath, this.filePath);
  }

  public close(): void {
    if (!this.db || this.closed) return;
    if (this.filePath !== ':memory:') {
      this.persist();
      if (fs.existsSync(this.filePath)) {
        try {
          fs.copyFileSync(this.filePath, `${this.filePath}.bak`);
        } catch {
          // Non-fatal backup error during shutdown
        }
      }
    }
    this.db.close();
    this.closed = true;
    this.db = null;
  }

  private queryAll<T>(sql: string, params: SqlValue[] = []): T[] {
    const db = this.requireDb();
    const stmt = db.prepare(sql);
    try {
      stmt.bind(params);
      const rows: T[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as unknown as T);
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  private queryOne<T>(sql: string, params: SqlValue[] = []): T | null {
    const rows = this.queryAll<T>(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  private execute(sql: string, params: SqlValue[] = [], autoPersist = true): void {
    const db = this.requireDb();
    db.run(sql, params);
    if (autoPersist) {
      this.persist();
    }
  }

  // ===== Settings =====
  public getSetting<T>(key: string, fallback: T): T {
    const row = this.queryOne<{ value_json: string }>('SELECT value_json FROM settings WHERE key = ?', [key]);
    if (!row) return fallback;
    try {
      return JSON.parse(row.value_json) as T;
    } catch {
      return fallback;
    }
  }

  public setSetting(key: string, value: unknown): void {
    this.execute(
      `INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      [key, JSON.stringify(value), nowIso()],
    );
  }

  public getAppSettings(defaultDir: string): AppSettings {
    const defaults: AppSettings = {
      theme: 'dark',
      preferredBrowser: 'edge',
      browserUserDataDir: defaultDir,
      browserHeadless: false,
      maxConcurrentTasks: 2,
      dailyTokenBudget: 200000,
      defaultModelSlot: {
        default: null,
        chat: null,
        vision: null,
        planning: null,
        summary: null,
      },
      autoSaveLogs: true,
      phase: 1,
    };
    const stored = this.getSetting<Partial<AppSettings>>('app_settings', {});
    return {
      ...defaults,
      ...stored,
      defaultModelSlot: {
        ...defaults.defaultModelSlot,
        ...(stored.defaultModelSlot ?? {}),
      },
      phase: 1,
    };
  }

  public saveAppSettings(settings: AppSettings): void {
    this.setSetting('app_settings', settings);
  }

  // ===== Personas =====
  public listPersonas(): PersonaCard[] {
    const rows = this.queryAll<Record<string, unknown>>(
      'SELECT * FROM personas ORDER BY is_active DESC, updated_at DESC',
    );
    return rows.map(mapPersona);
  }

  public getActivePersona(): PersonaCard | null {
    const row = this.queryOne<Record<string, unknown>>(
      'SELECT * FROM personas WHERE is_active = 1 ORDER BY updated_at DESC LIMIT 1',
    );
    return row ? mapPersona(row) : null;
  }

  public upsertPersona(input: Omit<PersonaCard, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): PersonaCard {
    const id = input.id?.trim() || createId('persona');
    const existing = this.queryOne<{ created_at: string }>('SELECT created_at FROM personas WHERE id = ?', [id]);
    const ts = nowIso();
    if (input.isActive) {
      this.execute('UPDATE personas SET is_active = 0', [], false);
    }
    this.execute(
      `INSERT INTO personas (id, name, nickname, bio, tone, language, system_prompt, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         nickname = excluded.nickname,
         bio = excluded.bio,
         tone = excluded.tone,
         language = excluded.language,
         system_prompt = excluded.system_prompt,
         is_active = excluded.is_active,
         updated_at = excluded.updated_at`,
      [
        id,
        input.name,
        input.nickname,
        input.bio,
        input.tone,
        input.language,
        input.systemPrompt,
        input.isActive ? 1 : 0,
        existing?.created_at ?? ts,
        ts,
      ],
    );
    const saved = this.queryOne<Record<string, unknown>>('SELECT * FROM personas WHERE id = ?', [id]);
    return mapPersona(saved!);
  }

  // ===== Interests =====
  public listInterests(): InterestProfile[] {
    const rows = this.queryAll<Record<string, unknown>>(
      'SELECT * FROM interests ORDER BY weight DESC, updated_at DESC',
    );
    return rows.map(mapInterest);
  }

  public upsertInterest(input: Omit<InterestProfile, 'id' | 'updatedAt'> & { id?: string }): InterestProfile {
    const id = input.id?.trim() || createId('interest');
    const ts = nowIso();
    this.execute(
      `INSERT INTO interests (id, topic, weight, keywords_json, notes, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         topic = excluded.topic,
         weight = excluded.weight,
         keywords_json = excluded.keywords_json,
         notes = excluded.notes,
         updated_at = excluded.updated_at`,
      [id, input.topic, input.weight, JSON.stringify(input.keywords), input.notes, ts],
    );
    const row = this.queryOne<Record<string, unknown>>('SELECT * FROM interests WHERE id = ?', [id]);
    return mapInterest(row!);
  }

  public deleteInterest(id: string): void {
    this.execute('DELETE FROM interests WHERE id = ?', [id]);
  }

  // ===== Memories =====
  public listMemories(filter?: { category?: MemoryCategory; query?: string; limit?: number }): MemoryItem[] {
    const clauses: string[] = [];
    const params: SqlValue[] = [];
    if (filter?.category) {
      clauses.push('category = ?');
      params.push(filter.category);
    }
    if (filter?.query?.trim()) {
      clauses.push('(title LIKE ? OR content LIKE ? OR tags_json LIKE ?)');
      const like = `%${filter.query.trim()}%`;
      params.push(like, like, like);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = Math.min(Math.max(filter?.limit ?? 100, 1), 500);
    params.push(limit);
    const rows = this.queryAll<Record<string, unknown>>(
      `SELECT * FROM memories ${where} ORDER BY importance DESC, updated_at DESC LIMIT ?`,
      params,
    );
    return rows.map(mapMemory);
  }

  public upsertMemory(
    input: Omit<MemoryItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ): MemoryItem {
    const id = input.id?.trim() || createId('mem');
    const existing = this.queryOne<{ created_at: string }>('SELECT created_at FROM memories WHERE id = ?', [id]);
    const ts = nowIso();
    this.execute(
      `INSERT INTO memories (id, category, title, content, tags_json, importance, source_task_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         category = excluded.category,
         title = excluded.title,
         content = excluded.content,
         tags_json = excluded.tags_json,
         importance = excluded.importance,
         source_task_id = excluded.source_task_id,
         updated_at = excluded.updated_at`,
      [
        id,
        input.category,
        input.title,
        input.content,
        JSON.stringify(input.tags),
        input.importance,
        input.sourceTaskId ?? null,
        existing?.created_at ?? ts,
        ts,
      ],
    );
    const row = this.queryOne<Record<string, unknown>>('SELECT * FROM memories WHERE id = ?', [id]);
    return mapMemory(row!);
  }

  public deleteMemory(id: string): void {
    this.execute('DELETE FROM memories WHERE id = ?', [id]);
  }

  // ===== Video Records & Learning Notes =====
  public listVideoRecords(limit = 100): VideoRecord[] {
    const rows = this.queryAll<Record<string, unknown>>(
      'SELECT * FROM video_records ORDER BY watched_at DESC LIMIT ?',
      [limit],
    );
    return rows.map(mapVideoRecord);
  }

  public insertVideoRecord(input: Omit<VideoRecord, 'id'>): VideoRecord {
    const id = createId('vid');
    this.execute(
      `INSERT INTO video_records (id, platform, video_url, video_id, author, title, duration_sec, watched_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.platform,
        input.videoUrl,
        input.videoId ?? null,
        input.author,
        input.title,
        input.durationSec ?? null,
        input.watchedAt,
        input.status,
      ],
    );
    const row = this.queryOne<Record<string, unknown>>('SELECT * FROM video_records WHERE id = ?', [id]);
    return mapVideoRecord(row!);
  }


  public listVideoAnalyses(limit = 100): Array<VideoAnalysis & { videoTitle?: string; videoUrl?: string; author?: string }> {
    const rows = this.queryAll<Record<string, unknown>>(
      `SELECT va.*, vr.title as video_title, vr.video_url as video_url, vr.author as video_author
       FROM video_analyses va
       LEFT JOIN video_records vr ON vr.id = va.video_record_id
       ORDER BY va.created_at DESC LIMIT ?`,
      [limit],
    );
    return rows.map((r) => ({
      id: String(r.id),
      videoRecordId: String(r.video_record_id),
      modelConfigId: r.model_config_id ? String(r.model_config_id) : null,
      summary: String(r.summary),
      keyPoints: safeJsonParse<string[]>(r.key_points_json, []),
      interestMatchScore:
        r.interest_match_score !== null && r.interest_match_score !== undefined
          ? Number(r.interest_match_score)
          : null,
      createdAt: String(r.created_at),
      videoTitle: r.video_title ? String(r.video_title) : undefined,
      videoUrl: r.video_url ? String(r.video_url) : undefined,
      author: r.video_author ? String(r.video_author) : undefined,
    }));
  }

  public updateVideoRecordStatus(id: string, status: VideoRecord['status']): void {
    this.execute('UPDATE video_records SET status = ? WHERE id = ?', [status, id]);
  }

  public adjustInterestWeight(topic: string, delta: number): InterestProfile | null {
    const clean = topic.trim();
    if (!clean) return null;
    const row = this.queryOne<Record<string, unknown>>(
      'SELECT * FROM interests WHERE LOWER(topic) = LOWER(?) LIMIT 1',
      [clean],
    );
    if (!row) return null;
    const currentWeight = Number(row.weight);
    const nextWeight = Math.min(1, Math.max(0, Number((currentWeight + delta).toFixed(3))));
    this.execute('UPDATE interests SET weight = ?, updated_at = ? WHERE id = ?', [
      nextWeight,
      nowIso(),
      String(row.id),
    ]);
    const updated = this.queryOne<Record<string, unknown>>('SELECT * FROM interests WHERE id = ?', [
      String(row.id),
    ]);
    return updated ? mapInterest(updated) : null;
  }

  // ===== Autopilot Sessions =====
  public createAutopilotSession(targetVideoCount: number): AutopilotSessionRecord {
    const id = createId('ap');
    const ts = nowIso();
    this.execute(
      `INSERT INTO autopilot_sessions (id, status, target_video_count, videos_watched, notes_saved, tokens_used, error_message, started_at, finished_at)
       VALUES (?, 'running', ?, 0, 0, 0, NULL, ?, NULL)`,
      [id, targetVideoCount, ts],
    );
    return {
      id,
      status: 'running',
      targetVideoCount,
      videosWatched: 0,
      notesSaved: 0,
      tokensUsed: 0,
      errorMessage: null,
      startedAt: ts,
      finishedAt: null,
    };
  }

  public updateAutopilotSession(
    id: string,
    patch: Partial<{
      status: AutopilotStatus;
      videosWatched: number;
      notesSaved: number;
      tokensUsed: number;
      errorMessage: string | null;
      finishedAt: string | null;
    }>,
  ): void {
    const current = this.queryOne<Record<string, unknown>>(
      'SELECT * FROM autopilot_sessions WHERE id = ?',
      [id],
    );
    if (!current) return;
    this.execute(
      `UPDATE autopilot_sessions SET
         status = ?, videos_watched = ?, notes_saved = ?, tokens_used = ?, error_message = ?, finished_at = ?
       WHERE id = ?`,
      [
        patch.status ?? String(current.status),
        patch.videosWatched ?? Number(current.videos_watched),
        patch.notesSaved ?? Number(current.notes_saved),
        patch.tokensUsed ?? Number(current.tokens_used),
        patch.errorMessage !== undefined ? patch.errorMessage : (current.error_message ? String(current.error_message) : null),
        patch.finishedAt !== undefined ? patch.finishedAt : (current.finished_at ? String(current.finished_at) : null),
        id,
      ],
    );
  }

  public listAutopilotSessions(limit = 30): AutopilotSessionRecord[] {
    const rows = this.queryAll<Record<string, unknown>>(
      'SELECT * FROM autopilot_sessions ORDER BY started_at DESC LIMIT ?',
      [limit],
    );
    return rows.map((r) => ({
      id: String(r.id),
      status: String(r.status) as AutopilotStatus,
      targetVideoCount: Number(r.target_video_count),
      videosWatched: Number(r.videos_watched),
      notesSaved: Number(r.notes_saved),
      tokensUsed: Number(r.tokens_used),
      errorMessage: r.error_message ? String(r.error_message) : null,
      startedAt: String(r.started_at),
      finishedAt: r.finished_at ? String(r.finished_at) : null,
    }));
  }

  public insertVideoAnalysis(input: Omit<VideoAnalysis, 'id' | 'createdAt'>): VideoAnalysis {
    const id = createId('va');
    const ts = nowIso();
    this.execute(
      `INSERT INTO video_analyses (id, video_record_id, model_config_id, summary, key_points_json, interest_match_score, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.videoRecordId,
        input.modelConfigId ?? null,
        input.summary,
        JSON.stringify(input.keyPoints),
        input.interestMatchScore ?? null,
        ts,
      ],
    );
    return { ...input, id, createdAt: ts };
  }

  public listLearningNotes(limit = 100): LearningNote[] {
    const rows = this.queryAll<Record<string, unknown>>(
      'SELECT * FROM learning_notes ORDER BY updated_at DESC LIMIT ?',
      [limit],
    );
    return rows.map(mapNote);
  }

  public upsertLearningNote(
    input: Omit<LearningNote, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ): LearningNote {
    const id = input.id?.trim() || createId('note');
    const existing = this.queryOne<{ created_at: string }>('SELECT created_at FROM learning_notes WHERE id = ?', [id]);
    const ts = nowIso();
    this.execute(
      `INSERT INTO learning_notes (id, video_record_id, title, content, tags_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         video_record_id = excluded.video_record_id,
         title = excluded.title,
         content = excluded.content,
         tags_json = excluded.tags_json,
         updated_at = excluded.updated_at`,
      [id, input.videoRecordId ?? null, input.title, input.content, JSON.stringify(input.tags), existing?.created_at ?? ts, ts],
    );
    const row = this.queryOne<Record<string, unknown>>('SELECT * FROM learning_notes WHERE id = ?', [id]);
    return mapNote(row!);
  }

  public deleteLearningNote(id: string): void {
    this.execute('DELETE FROM learning_notes WHERE id = ?', [id]);
  }

  // ===== Tasks =====
  public listTasks(limit = 100): AgentTask[] {
    const rows = this.queryAll<Record<string, unknown>>(
      'SELECT * FROM tasks ORDER BY created_at DESC LIMIT ?',
      [limit],
    );
    return rows.map(mapTask);
  }

  public getTask(id: string): AgentTask | null {
    const row = this.queryOne<Record<string, unknown>>('SELECT * FROM tasks WHERE id = ?', [id]);
    return row ? mapTask(row) : null;
  }

  public createTask(input: {
    id?: string;
    title: string;
    kind: TaskKind;
    inputPayload: Record<string, unknown>;
    maxAttempts?: number;
    tokenBudget?: number;
  }): AgentTask {
    const id = input.id || createId('task');
    const ts = nowIso();
    this.execute(
      `INSERT INTO tasks (id, title, kind, status, input_payload_json, output_payload_json, error_message, attempts, max_attempts, token_budget, tokens_used, created_at, started_at, finished_at, updated_at)
       VALUES (?, ?, ?, 'pending', ?, NULL, NULL, 0, ?, ?, 0, ?, NULL, NULL, ?)`,
      [
        id,
        input.title,
        input.kind,
        JSON.stringify(input.inputPayload ?? {}),
        input.maxAttempts ?? 2,
        input.tokenBudget ?? 20000,
        ts,
        ts,
      ],
    );
    return this.getTask(id)!;
  }

  public updateTask(
    id: string,
    patch: Partial<{
      status: TaskStatus;
      outputPayload: Record<string, unknown> | null;
      errorMessage: string | null;
      attempts: number;
      tokensUsed: number;
      startedAt: string | null;
      finishedAt: string | null;
    }>,
  ): AgentTask | null {
    const current = this.getTask(id);
    if (!current) return null;
    const next = {
      status: patch.status ?? current.status,
      outputPayload: patch.outputPayload !== undefined ? patch.outputPayload : current.outputPayload,
      errorMessage: patch.errorMessage !== undefined ? patch.errorMessage : current.errorMessage,
      attempts: patch.attempts ?? current.attempts,
      tokensUsed: patch.tokensUsed ?? current.tokensUsed,
      startedAt: patch.startedAt !== undefined ? patch.startedAt : current.startedAt,
      finishedAt: patch.finishedAt !== undefined ? patch.finishedAt : current.finishedAt,
    };
    this.execute(
      `UPDATE tasks SET
         status = ?,
         output_payload_json = ?,
         error_message = ?,
         attempts = ?,
         tokens_used = ?,
         started_at = ?,
         finished_at = ?,
         updated_at = ?
       WHERE id = ?`,
      [
        next.status,
        next.outputPayload ? JSON.stringify(next.outputPayload) : null,
        next.errorMessage,
        next.attempts,
        next.tokensUsed,
        next.startedAt,
        next.finishedAt,
        nowIso(),
        id,
      ],
    );
    return this.getTask(id);
  }

  // ===== Logs =====
  public insertLog(entry: Omit<TaskLogEntry, 'id' | 'createdAt'>): TaskLogEntry {
    const id = createId('log');
    const ts = nowIso();
    this.execute(
      `INSERT INTO task_logs (id, task_id, level, source, message, meta_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        entry.taskId ?? null,
        entry.level,
        entry.source,
        entry.message,
        entry.meta ? JSON.stringify(entry.meta) : null,
        ts,
      ],
    );
    return { ...entry, id, createdAt: ts };
  }

  public listLogs(filter?: { taskId?: string; level?: TaskLogEntry['level']; limit?: number }): TaskLogEntry[] {
    const clauses: string[] = [];
    const params: SqlValue[] = [];
    if (filter?.taskId) {
      clauses.push('task_id = ?');
      params.push(filter.taskId);
    }
    if (filter?.level) {
      clauses.push('level = ?');
      params.push(filter.level);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = Math.min(Math.max(filter?.limit ?? 100, 1), 500);
    params.push(limit);
    const rows = this.queryAll<Record<string, unknown>>(
      `SELECT * FROM task_logs ${where} ORDER BY created_at DESC LIMIT ?`,
      params,
    );
    return rows.map(mapLog);
  }

  public clearLogs(): void {
    this.execute('DELETE FROM task_logs');
  }

  // ===== Models & Usage =====
  public listStoredModels(): StoredModelConfigRow[] {
    const rows = this.queryAll<Record<string, unknown>>(
      'SELECT * FROM model_configs ORDER BY is_default DESC, updated_at DESC',
    );
    return rows.map(mapStoredModel);
  }

  public getStoredModel(id: string): StoredModelConfigRow | null {
    const row = this.queryOne<Record<string, unknown>>('SELECT * FROM model_configs WHERE id = ?', [id]);
    return row ? mapStoredModel(row) : null;
  }

  public upsertModelConfig(input: {
    id?: string;
    name: string;
    provider: ModelProvider;
    baseUrl: string;
    modelName: string;
    supportsVision: boolean;
    inputPricePer1M: number;
    outputPricePer1M: number;
    apiKeyEncrypted?: string;
    apiKeyHint?: string;
    isDefault: boolean;
  }): StoredModelConfigRow {
    const id = input.id?.trim() || createId('model');
    const existing = this.getStoredModel(id);
    const ts = nowIso();
    if (input.isDefault) {
      this.execute('UPDATE model_configs SET is_default = 0', [], false);
    }
    const encrypted =
      input.apiKeyEncrypted !== undefined ? input.apiKeyEncrypted : existing?.apiKeyEncrypted ?? '';
    const hint = input.apiKeyHint !== undefined ? input.apiKeyHint : existing?.apiKeyHint ?? '';

    this.execute(
      `INSERT INTO model_configs (id, name, provider, base_url, model_name, supports_vision, input_price_per_1m, output_price_per_1m, api_key_encrypted, api_key_hint, is_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         provider = excluded.provider,
         base_url = excluded.base_url,
         model_name = excluded.model_name,
         supports_vision = excluded.supports_vision,
         input_price_per_1m = excluded.input_price_per_1m,
         output_price_per_1m = excluded.output_price_per_1m,
         api_key_encrypted = excluded.api_key_encrypted,
         api_key_hint = excluded.api_key_hint,
         is_default = excluded.is_default,
         updated_at = excluded.updated_at`,
      [
        id,
        input.name,
        input.provider,
        input.baseUrl,
        input.modelName,
        input.supportsVision ? 1 : 0,
        input.inputPricePer1M,
        input.outputPricePer1M,
        encrypted,
        hint,
        input.isDefault ? 1 : 0,
        existing?.createdAt ?? ts,
        ts,
      ],
    );
    return this.getStoredModel(id)!;
  }

  public deleteModelConfig(id: string): void {
    this.execute('DELETE FROM model_configs WHERE id = ?', [id]);
  }

  public insertModelUsage(input: Omit<ModelUsageRecord, 'id' | 'createdAt'>): ModelUsageRecord {
    const id = createId('usage');
    const ts = nowIso();
    this.execute(
      `INSERT INTO model_usage (id, task_id, model_config_id, provider, model_name, prompt_tokens, completion_tokens, total_tokens, estimated_cost_usd, latency_ms, success, error_message, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.taskId ?? null,
        input.modelConfigId ?? null,
        input.provider,
        input.modelName,
        input.promptTokens,
        input.completionTokens,
        input.totalTokens,
        input.estimatedCostUsd,
        input.latencyMs,
        input.success ? 1 : 0,
        input.errorMessage ?? null,
        ts,
      ],
    );
    return { ...input, id, createdAt: ts };
  }

  public getUsageSummary(sinceDatePrefix?: string): {
    totalTokens: number;
    promptTokens: number;
    completionTokens: number;
    estimatedCostUsd: number;
    callCount: number;
    recent: ModelUsageRecord[];
  } {
    const prefix = sinceDatePrefix ?? todayDatePrefix();
    const agg = this.queryOne<{
      total_tokens: number | null;
      prompt_tokens: number | null;
      completion_tokens: number | null;
      cost: number | null;
      cnt: number;
    }>(
      `SELECT
         SUM(total_tokens) as total_tokens,
         SUM(prompt_tokens) as prompt_tokens,
         SUM(completion_tokens) as completion_tokens,
         SUM(estimated_cost_usd) as cost,
         COUNT(*) as cnt
       FROM model_usage
       WHERE created_at >= ?`,
      [`${prefix}T00:00:00.000Z`],
    );

    const recentRows = this.queryAll<Record<string, unknown>>(
      'SELECT * FROM model_usage ORDER BY created_at DESC LIMIT 30',
    );

    return {
      totalTokens: Number(agg?.total_tokens ?? 0),
      promptTokens: Number(agg?.prompt_tokens ?? 0),
      completionTokens: Number(agg?.completion_tokens ?? 0),
      estimatedCostUsd: Number(agg?.cost ?? 0),
      callCount: Number(agg?.cnt ?? 0),
      recent: recentRows.map(mapUsage),
    };
  }

  public getCounts() {
    const countOf = (table: string, where = '') => {
      const row = this.queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM ${table} ${where}`);
      return Number(row?.cnt ?? 0);
    };
    return {
      personas: countOf('personas'),
      interests: countOf('interests'),
      memories: countOf('memories'),
      videos: countOf('video_records'),
      notes: countOf('learning_notes'),
      tasksTotal: countOf('tasks'),
      tasksRunning: countOf('tasks', "WHERE status = 'running'"),
      tasksCompleted: countOf('tasks', "WHERE status = 'completed'"),
      modelsConfigured: countOf('model_configs'),
    };
  }
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapPersona(r: Record<string, unknown>): PersonaCard {
  return {
    id: String(r.id),
    name: String(r.name),
    nickname: String(r.nickname),
    bio: String(r.bio),
    tone: String(r.tone),
    language: String(r.language),
    systemPrompt: String(r.system_prompt),
    isActive: Number(r.is_active) === 1,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapInterest(r: Record<string, unknown>): InterestProfile {
  return {
    id: String(r.id),
    topic: String(r.topic),
    weight: Number(r.weight),
    keywords: safeJsonParse<string[]>(r.keywords_json, []),
    notes: String(r.notes),
    updatedAt: String(r.updated_at),
  };
}

function mapMemory(r: Record<string, unknown>): MemoryItem {
  return {
    id: String(r.id),
    category: String(r.category) as MemoryCategory,
    title: String(r.title),
    content: String(r.content),
    tags: safeJsonParse<string[]>(r.tags_json, []),
    importance: Number(r.importance),
    sourceTaskId: r.source_task_id ? String(r.source_task_id) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapVideoRecord(r: Record<string, unknown>): VideoRecord {
  return {
    id: String(r.id),
    platform: 'douyin',
    videoUrl: String(r.video_url),
    videoId: r.video_id ? String(r.video_id) : null,
    author: String(r.author),
    title: String(r.title),
    durationSec: r.duration_sec !== null && r.duration_sec !== undefined ? Number(r.duration_sec) : null,
    watchedAt: String(r.watched_at),
    status: String(r.status) as VideoRecord['status'],
  };
}

function mapNote(r: Record<string, unknown>): LearningNote {
  return {
    id: String(r.id),
    videoRecordId: r.video_record_id ? String(r.video_record_id) : null,
    title: String(r.title),
    content: String(r.content),
    tags: safeJsonParse<string[]>(r.tags_json, []),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapTask(r: Record<string, unknown>): AgentTask {
  return {
    id: String(r.id),
    title: String(r.title),
    kind: String(r.kind) as TaskKind,
    status: String(r.status) as TaskStatus,
    inputPayload: safeJsonParse<Record<string, unknown>>(r.input_payload_json, {}),
    outputPayload: r.output_payload_json ? safeJsonParse<Record<string, unknown>>(r.output_payload_json, {}) : null,
    errorMessage: r.error_message ? String(r.error_message) : null,
    attempts: Number(r.attempts),
    maxAttempts: Number(r.max_attempts),
    tokenBudget: Number(r.token_budget),
    tokensUsed: Number(r.tokens_used),
    createdAt: String(r.created_at),
    startedAt: r.started_at ? String(r.started_at) : null,
    finishedAt: r.finished_at ? String(r.finished_at) : null,
    updatedAt: String(r.updated_at),
  };
}

function mapLog(r: Record<string, unknown>): TaskLogEntry {
  return {
    id: String(r.id),
    taskId: r.task_id ? String(r.task_id) : null,
    level: String(r.level) as TaskLogEntry['level'],
    source: String(r.source),
    message: String(r.message),
    meta: r.meta_json ? safeJsonParse<Record<string, unknown>>(r.meta_json, {}) : null,
    createdAt: String(r.created_at),
  };
}

function mapStoredModel(r: Record<string, unknown>): StoredModelConfigRow {
  const apiKeyEncrypted = String(r.api_key_encrypted ?? '');
  return {
    id: String(r.id),
    name: String(r.name),
    provider: String(r.provider) as ModelProvider,
    baseUrl: String(r.base_url),
    modelName: String(r.model_name),
    supportsVision: Number(r.supports_vision) === 1,
    inputPricePer1M: Number(r.input_price_per_1m),
    outputPricePer1M: Number(r.output_price_per_1m),
    hasApiKey: apiKeyEncrypted.length > 0,
    apiKeyHint: String(r.api_key_hint ?? ''),
    apiKeyEncrypted,
    isDefault: Number(r.is_default) === 1,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapUsage(r: Record<string, unknown>): ModelUsageRecord {
  return {
    id: String(r.id),
    taskId: r.task_id ? String(r.task_id) : null,
    modelConfigId: r.model_config_id ? String(r.model_config_id) : null,
    provider: String(r.provider) as ModelProvider,
    modelName: String(r.model_name),
    promptTokens: Number(r.prompt_tokens),
    completionTokens: Number(r.completion_tokens),
    totalTokens: Number(r.total_tokens),
    estimatedCostUsd: Number(r.estimated_cost_usd),
    latencyMs: Number(r.latency_ms),
    success: Number(r.success) === 1,
    errorMessage: r.error_message ? String(r.error_message) : null,
    createdAt: String(r.created_at),
  };
}
