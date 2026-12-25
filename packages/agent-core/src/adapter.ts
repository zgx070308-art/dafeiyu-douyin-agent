import type { AgentTask, AutopilotConfig, AutopilotSessionState, TaskKind } from '@dafeiyu/shared';

/**
 * Reserved adapter interface for future host integrations (e.g., DSH Plugin adapter).
 * Phase 1 runs completely standalone via DesktopHostAdapter with zero DSH dependencies.
 */
export interface AgentHostAdapter {
  readonly hostId: string;
  readonly hostName: string;
  onTaskUpdated?(task: AgentTask): void;
  onLog?(level: 'debug' | 'info' | 'warn' | 'error', source: string, message: string): void;
}

export interface ToolExecutionContext {
  task: AgentTask;
  signal: AbortSignal;
  reportTokens(tokens: number): void;
  log(level: 'debug' | 'info' | 'warn' | 'error', message: string, meta?: Record<string, unknown>): void;
}

export interface AgentTool {
  name: string;
  description: string;
  kinds: TaskKind[];
  execute(input: Record<string, unknown>, ctx: ToolExecutionContext): Promise<Record<string, unknown>>;
}

export interface AutopilotRunner {
  start(config: AutopilotConfig): AutopilotSessionState;
  getState(): AutopilotSessionState;
}
