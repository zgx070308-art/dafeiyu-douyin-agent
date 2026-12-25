import { describe, it, expect } from 'vitest';
import { DaFeiYuDatabase } from '@dafeiyu/database';
import { MemoryService } from '@dafeiyu/memory';
import { createLocalAesCipher, ModelRouter } from '@dafeiyu/model-router';
import { BrowserEngine } from '@dafeiyu/browser-engine';
import { createLogger } from '@dafeiyu/shared';
import { AgentRuntime } from './runtime';

describe('@dafeiyu/agent-core', () => {
  async function setup() {
    const db = new DaFeiYuDatabase({ filePath: ':memory:' });
    await db.init();
    const logger = createLogger((entry) => db.insertLog(entry));
    const memory = new MemoryService(db);
    const modelRouter = new ModelRouter(db, createLocalAesCipher(), logger);
    const browser = new BrowserEngine('/tmp/dafeiyu-test-agent', logger);
    const runtime = new AgentRuntime({
      db,
      memory,
      modelRouter,
      browser,
      logger,
      defaultUserDataDir: '/tmp/dafeiyu-test-agent',
    });
    return { db, runtime };
  }

  it('executes diagnostic task end-to-end without UI', async () => {
    const { db, runtime } = await setup();
    const task = runtime.createAndEnqueueTask({
      title: '系统自检',
      kind: 'system_diagnostic',
    });
    await runtime.waitForIdle();
    const done = runtime.getTask(task.id);
    expect(done?.status).toBe('completed');
    expect(done?.outputPayload?.status).toBe('ok');
    expect(db.listLogs().length).toBeGreaterThan(0);
    db.close();
  });

  it('supports finite retry and records failure cleanly', async () => {
    const { db, runtime } = await setup();
    let calls = 0;
    runtime.registerTool({
      name: 'flaky_tool',
      description: 'test retry',
      kinds: ['model_test'],
      execute: async () => {
        calls += 1;
        if (calls < 2) throw new Error('temporary network error');
        return { recovered: true };
      },
    });
    const task = runtime.createAndEnqueueTask({
      title: '重试测试',
      kind: 'model_test',
      maxAttempts: 2,
    });
    await runtime.waitForIdle();
    expect(runtime.getTask(task.id)?.status).toBe('completed');
    expect(runtime.getTask(task.id)?.attempts).toBe(2);
    db.close();
  });

  it('supports cancel on paused autopilot task', async () => {
    const { db, runtime } = await setup();
    const task = runtime.createAndEnqueueTask({
      title: '第二阶段占位守卫测试',
      kind: 'douyin_autopilot',
    });
    runtime.pauseTask(task.id);
    const cancelled = runtime.cancelTask(task.id);
    expect(cancelled?.status).toBe('cancelled');
    await runtime.waitForIdle();
    db.close();
  });
});
