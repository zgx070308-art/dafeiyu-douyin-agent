# 模块架构说明

## 设计原则

1. **核心引擎与 UI 彻底解耦**：`packages/agent-core`、`packages/database`、`packages/memory`、`packages/model-router`、`packages/browser-engine` 均不依赖 Electron 或 React，可在纯 Node.js 环境下运行单元测试或被其他宿主复用。
2. **零 DSH 依赖**：第一阶段为完全独立的 Windows 桌面程序，通过 `AgentHostAdapter` 接口预留未来扩展点。
3. **最小依赖与低内存**：
   - 使用 `sql.js`（WASM SQLite）免去 Windows 原生 C++ 编译和 ABI 重建成本；
   - 使用 `playwright-core` 直接复用本机安装的 Microsoft Edge（备用 Chrome），不下载数百 MB 的浏览器内核；
   - 不引入本地大模型依赖。

## 依赖关系

```
apps/renderer (React + Vite, 无 Node 权限)
        │  window.dafeiyu (contextBridge + IPC)
        ▼
apps/desktop (Electron Main + Zod 校验 + safeStorage)
        │
        ▼
packages/agent-core (独立 Runtime + AgentHostAdapter 预留)
   ├── packages/memory ────────► packages/database (sql.js WASM)
   ├── packages/model-router ──► packages/database
   └── packages/browser-engine (playwright-core -> Edge/Chrome)
        │
        ▼
packages/shared (公共类型 + IPC Schema + 日志脱敏)
```

## 未来 DSH 插件适配方式

未来如需开发 DSH 插件版，只需新增适配器包实现 `AgentHostAdapter`：

```ts
import type { AgentHostAdapter } from '@dafeiyu/agent-core';

export class DshHostAdapter implements AgentHostAdapter {
  readonly hostId = 'dsh-plugin';
  readonly hostName = 'DSH Plugin Adapter';
  onTaskUpdated(task) { /* 转发任务状态事件 */ }
  onLog(level, source, message) { /* 转发日志 */ }
}
```

主仓库无需修改 `agent-core`、`database`、`memory` 或 `model-router` 即可复用全部能力。
