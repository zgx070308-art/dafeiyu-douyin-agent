export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS personas (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        nickname TEXT NOT NULL DEFAULT '大肥鱼',
        bio TEXT NOT NULL DEFAULT '',
        tone TEXT NOT NULL DEFAULT '冷静、好奇、简洁',
        language TEXT NOT NULL DEFAULT 'zh-CN',
        system_prompt TEXT NOT NULL DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS interests (
        id TEXT PRIMARY KEY,
        topic TEXT NOT NULL,
        weight REAL NOT NULL DEFAULT 0.5,
        keywords_json TEXT NOT NULL DEFAULT '[]',
        notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        importance INTEGER NOT NULL DEFAULT 3,
        source_task_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_memories_category ON memories(category);

      CREATE TABLE IF NOT EXISTS video_records (
        id TEXT PRIMARY KEY,
        platform TEXT NOT NULL DEFAULT 'douyin',
        video_url TEXT NOT NULL,
        video_id TEXT,
        author TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL DEFAULT '',
        duration_sec INTEGER,
        watched_at TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'watched'
      );

      CREATE TABLE IF NOT EXISTS video_analyses (
        id TEXT PRIMARY KEY,
        video_record_id TEXT NOT NULL,
        model_config_id TEXT,
        summary TEXT NOT NULL DEFAULT '',
        key_points_json TEXT NOT NULL DEFAULT '[]',
        interest_match_score REAL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (video_record_id) REFERENCES video_records(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS learning_notes (
        id TEXT PRIMARY KEY,
        video_record_id TEXT,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (video_record_id) REFERENCES video_records(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        kind TEXT NOT NULL,
        status TEXT NOT NULL,
        input_payload_json TEXT NOT NULL DEFAULT '{}',
        output_payload_json TEXT,
        error_message TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 2,
        token_budget INTEGER NOT NULL DEFAULT 0,
        tokens_used INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        started_at TEXT,
        finished_at TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);

      CREATE TABLE IF NOT EXISTS task_logs (
        id TEXT PRIMARY KEY,
        task_id TEXT,
        level TEXT NOT NULL,
        source TEXT NOT NULL,
        message TEXT NOT NULL,
        meta_json TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_task_logs_created_at ON task_logs(created_at);

      CREATE TABLE IF NOT EXISTS model_configs (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        provider TEXT NOT NULL,
        base_url TEXT NOT NULL,
        model_name TEXT NOT NULL,
        supports_vision INTEGER NOT NULL DEFAULT 0,
        input_price_per_1m REAL NOT NULL DEFAULT 0,
        output_price_per_1m REAL NOT NULL DEFAULT 0,
        api_key_encrypted TEXT NOT NULL DEFAULT '',
        api_key_hint TEXT NOT NULL DEFAULT '',
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS model_usage (
        id TEXT PRIMARY KEY,
        task_id TEXT,
        model_config_id TEXT,
        provider TEXT NOT NULL,
        model_name TEXT NOT NULL,
        prompt_tokens INTEGER NOT NULL DEFAULT 0,
        completion_tokens INTEGER NOT NULL DEFAULT 0,
        total_tokens INTEGER NOT NULL DEFAULT 0,
        estimated_cost_usd REAL NOT NULL DEFAULT 0,
        latency_ms INTEGER NOT NULL DEFAULT 0,
        success INTEGER NOT NULL DEFAULT 1,
        error_message TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_model_usage_created_at ON model_usage(created_at);

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 2,
    name: 'autopilot_sessions_v2',
    sql: `
      CREATE TABLE IF NOT EXISTS autopilot_sessions (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        target_video_count INTEGER NOT NULL DEFAULT 5,
        videos_watched INTEGER NOT NULL DEFAULT 0,
        notes_saved INTEGER NOT NULL DEFAULT 0,
        tokens_used INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        started_at TEXT NOT NULL,
        finished_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_video_analyses_record_id ON video_analyses(video_record_id);
      CREATE INDEX IF NOT EXISTS idx_autopilot_sessions_started_at ON autopilot_sessions(started_at);
    `,
  },
];
