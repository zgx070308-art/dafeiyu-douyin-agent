import { describe, it, expect, vi } from 'vitest';
import type { AgentTask } from '@dafeiyu/shared';
import { DshPluginHostAdapter } from './index';

describe('@dafeiyu/dsh-adapter', () => {
  it('forwards task and log events cleanly without DSH runtime dependencies', () => {
    const emitTaskEvent = vi.fn();
    const emitLogEvent = vi.fn();
    const adapter = new DshPluginHostAdapter({ emitTaskEvent, emitLogEvent });

    const sampleTask: AgentTask = {
      id: 'task_1',
      title: 'Adapter test',
      kind: 'system_diagnostic',
      status: 'completed',
      inputPayload: {},
      outputPayload: { status: 'ok' },
      errorMessage: null,
      attempts: 1,
      maxAttempts: 2,
      tokenBudget: 1000,
      tokensUsed: 0,
      createdAt: new Date().toISOString(),
      startedAt: null,
      finishedAt: null,
      updatedAt: new Date().toISOString(),
    };

    adapter.onTaskUpdated(sampleTask);
    adapter.onLog('info', 'agent-core', 'bridge ok');

    expect(emitTaskEvent).toHaveBeenCalledTimes(1);
    expect(emitTaskEvent.mock.calls[0][0].hostId).toBe('dsh-plugin-adapter');
    expect(emitLogEvent).toHaveBeenCalledTimes(1);
    expect(emitLogEvent.mock.calls[0][0].message).toBe('bridge ok');
  });
});
