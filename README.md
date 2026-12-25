# 大肥鱼 Douyin Agent（完整整合版）

独立运行的 Windows 桌面 AI Agent，核心引擎与桌面 UI 分离，**零 DSH 依赖**，**不下载大型浏览器内核**（优先复用本机 Microsoft Edge，Chrome 备用），本地 SQLite（Schema v2）统一管理人格、兴趣、记忆、观看记录、视频分析、学习笔记、任务、日志、自动驾驶会话与模型调用统计。

## 环境要求

- 开发环境：Node.js `>= 18.18.0`（推荐 Node.js 20 LTS）、npm 9+
- 目标运行环境：Windows 10 / 11 / Windows Server 2022 x64
- 最低硬件：2 核 CPU、4GB RAM
- 浏览器：本机安装 Microsoft Edge（优先）或 Google Chrome（备用）

## 快速开始

```bash
npm install
npm run build
npm test
npm start
```

## 打包 Windows x64 安装包（二选一）

1. **Windows 本机一键打包**：双击运行 `scripts/build-win.bat`（或 PowerShell 执行 `scripts/build-win.ps1` / `npm run dist:win`），产物位于 `release/`。
2. **GitHub Actions 云端自动打包**：推送代码至 GitHub 后，手动触发工作流 `.github/workflows/build-win.yml`（或推送 `v*` 标签），即可下载 `dafeiyu-douyin-agent-win-x64`（NSIS 安装包 + 便携版 `.exe`）。

## 已整合模块（10 个工作区）

- `packages/shared`：公共领域类型、IPC 通道定义、Zod 严格参数校验与密钥脱敏日志工具
- `packages/database`：`sql.js`（WASM SQLite）本地数据中心，Schema v2 版本迁移、迁移前 `.bak` 备份、`temp + fsync + rename` 原子写入
- `packages/memory`：人格卡、兴趣画像权重（0–1 约束）、长期记忆管理与 System Context 拼装
- `packages/model-router`：Gemini API、OpenAI 兼容接口、自定义 Base URL / 模型名、加密 API Key、连通性与 1×1 PNG 视觉能力检测、每日 Token 预算控制及费用统计
- `packages/browser-engine`：`playwright-core`（1.49.1 按需懒加载）复用本机 Edge / Chrome（专用 `userDataDir`，用户自行登录，不保存密码、不提取 Cookie）、可配置 `DouyinSelectorConfig`、人机验证/登录弹窗检测与 `<video>` 帧截图
- `packages/douyin-learner`：抖音自主观看与视频学习引擎（`DouyinAutopilotController`）、严格 JSON 分析解析器、动态兴趣权重微调，以及学习资料库 Markdown / UTF-8 BOM CSV 导出器
- `packages/agent-core`：独立 Agent Runtime（任务队列、工具注册、暂停/恢复/取消、有限重试、Token 预算控制），已真实集成 `AutopilotRunner` 工具调用，并预留 `AgentHostAdapter` 接口
- `packages/dsh-adapter`：零 DSH 运行时依赖的独立 `DshPluginHostAdapter` 桥接包
- `apps/desktop`：Electron 主进程、安全 Preload（`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`）、Zod IPC 校验、`safeStorage`（Windows DPAPI）密钥加密、原生导出保存对话框与退出保护
- `apps/renderer`：React + TypeScript + Vite 现代化深色中文桌面 UI（9 大页面：首页仪表盘、Agent 任务对话、抖音自动驾驶控制台、视频学习资料库 + 导出、人格与兴趣设置、长期记忆管理、模型与 API 配置 + 按任务模型路由与全局预算设置、任务历史、系统诊断与运行日志）

## 安全与合规原则

1. Google AI Plus 客户端会员不可直接作为普通 API 接口使用，本软件不提取任何客户端凭据。
2. API Key 经 `safeStorage`（Windows DPAPI）加密保存，严禁写入日志或明文配置。
3. 遇到人机验证或登录弹窗时自动暂停并提示人工处理，不提取 Cookie、不绕过验证。
4. Renderer 进程禁止直接访问 Node.js，全部 IPC 调用经 Zod 严格校验。
