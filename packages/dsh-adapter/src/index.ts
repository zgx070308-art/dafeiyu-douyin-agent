import type { AgentHostAdapter } from '@dafeiyu/agent-core';
import type { AgentTask } from '@dafeiyu/shared';

export interface DshEventSink {
  emitTaskEvent(event: { hostId: string; task: AgentTask; timestamp: string }): void;
  emitLogEvent(event: {
    hostId: string;
    level: 'debug' | 'info' | 'warn' | 'error';
    source: string;
    message: string;
    timestamp: string;
  }): void;
}

/**
 * Decoupled adapter bridging AgentRuntime to a future DSH plugin host.
 * Contains zero DSH runtime dependencies so the core application stays 100% standalone.
 */
export class DshPluginHostAdapter implements AgentHostAdapter {
  public readonly hostId = 'dsh-plugin-adapter';
  public readonly hostName = 'DSH Plugin Bridge (Decoupled)';

  constructor(private readonly sink: DshEventSink) {}

  public onTaskUpdated(task: AgentTask): void {
    this.sink.emitTaskEvent({
      hostId: this.hostId,
      task,
      timestamp: new Date().toISOString(),
    });
  }

  public onLog(level: 'debug' | 'info' | 'warn' | 'error', source: string, message: string): void {
    this.sink.emitLogEvent({
      hostId: this.hostId,
      level,
      source,
      message,
      timestamp: new Date().toISOString(),
    });
  }
}
