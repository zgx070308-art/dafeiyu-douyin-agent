import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DaFeiYuDatabase } from './database';

describe('@dafeiyu/database', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const d of tempDirs.splice(0)) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  });

  it('initializes schema migrations and seeds default persona once', async () => {
    const db = new DaFeiYuDatabase({ filePath: ':memory:' });
    await db.init();
    expect(db.isReady()).toBe(true);
    expect(db.getSchemaVersion()).toBe(2);
    const active = db.getActivePersona();
    expect(active?.nickname).toBe('大肥鱼');
    db.close();
  });

  it('persists data atomically on disk and preserves history across reopen', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dafeiyu-db-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'agent.sqlite');

    const db1 = new DaFeiYuDatabase({ filePath: dbPath });
    await db1.init();
    db1.upsertMemory({
      category: 'fact',
      title: '测试记忆',
      content: '用于验证持久化与版本迁移机制',
      tags: ['test'],
      importance: 4,
      sourceTaskId: null,
    });
    const task = db1.createTask({
      title: '诊断任务',
      kind: 'system_diagnostic',
      inputPayload: { check: true },
    });
    db1.close();

    expect(fs.existsSync(dbPath)).toBe(true);
    expect(fs.existsSync(`${dbPath}.bak`)).toBe(true);

    const db2 = new DaFeiYuDatabase({ filePath: dbPath });
    await db2.init();
    expect(db2.listMemories().length).toBe(1);
    expect(db2.listMemories()[0].title).toBe('测试记忆');
    expect(db2.getTask(task.id)?.status).toBe('pending');
    db2.close();
  });
});
