import { Component, useState, type ReactNode } from 'react';
import {
  Activity,
  BookOpen,
  Bot,
  Brain,
  Cpu,
  Globe,
  LayoutDashboard,
  ListChecks,
  UserCircle,
} from 'lucide-react';
import { DashboardPage } from './pages/DashboardPage';
import { ChatPage } from './pages/ChatPage';
import { DouyinPage } from './pages/DouyinPage';
import { LibraryPage } from './pages/LibraryPage';
import { PersonaPage } from './pages/PersonaPage';
import { MemoryPage } from './pages/MemoryPage';
import { ModelsPage } from './pages/ModelsPage';
import { TasksPage } from './pages/TasksPage';
import { DiagnosticsPage } from './pages/DiagnosticsPage';

type PageKey =
  | 'dashboard'
  | 'chat'
  | 'douyin'
  | 'library'
  | 'persona'
  | 'memory'
  | 'models'
  | 'tasks'
  | 'diagnostics';

const NAV_ITEMS: Array<{ key: PageKey; label: string; icon: any }> = [
  { key: 'dashboard', label: '首页仪表盘', icon: LayoutDashboard },
  { key: 'chat', label: 'Agent 任务对话', icon: Bot },
  { key: 'douyin', label: '抖音自动驾驶', icon: Globe },
  { key: 'library', label: '视频学习资料库', icon: BookOpen },
  { key: 'persona', label: '人格与兴趣设置', icon: UserCircle },
  { key: 'memory', label: '长期记忆管理', icon: Brain },
  { key: 'models', label: '模型与 API 配置', icon: Cpu },
  { key: 'tasks', label: '任务历史', icon: ListChecks },
  { key: 'diagnostics', label: '系统诊断与日志', icon: Activity },
];


class PageErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(err: Error) {
    return { error: err?.message || String(err) };
  }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }
  render() {
    if (this.state.error) {
      return (
        <div className="card">
          <div className="card-title"><span>页面渲染出错</span></div>
          <div className="banner banner-danger">{this.state.error}</div>
          <button className="btn btn-primary" onClick={() => this.setState({ error: null })}>重试</button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const [page, setPage] = useState<PageKey>('dashboard');
  const current = NAV_ITEMS.find((n) => n.key === page)!;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">鱼</div>
          <div>
            <div className="brand-title">大肥鱼 Agent</div>
            <div className="brand-sub">Douyin · Phase 2</div>
          </div>
        </div>

        <nav className="nav-list">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                className={`nav-btn ${page === item.key ? 'active' : ''}`}
                onClick={() => setPage(item.key)}
              >
                <Icon size={16} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div>独立运行模式（无 DSH 依赖）</div>
          <div>v0.1.0 · Electron + SQLite</div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-title">{current.label}</div>
          <div className="topbar-status">
            <span className="badge badge-ok">本地 SQLite 数据中心</span>
            <span className="badge badge-accent">第二阶段 · 自主学习</span>
          </div>
        </header>

        <div className="page-scroll">
          <PageErrorBoundary resetKey={page}>
          {page === 'dashboard' && <DashboardPage onNavigate={(k) => setPage(k as PageKey)} />}
          {page === 'chat' && <ChatPage />}
          {page === 'douyin' && <DouyinPage />}
          {page === 'library' && <LibraryPage />}
          {page === 'persona' && <PersonaPage />}
          {page === 'memory' && <MemoryPage />}
          {page === 'models' && <ModelsPage />}
          {page === 'tasks' && <TasksPage />}
          {page === 'diagnostics' && <DiagnosticsPage />}
          </PageErrorBoundary>
        </div>
      </main>
    </div>
  );
}
