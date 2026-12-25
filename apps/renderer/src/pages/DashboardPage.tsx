import { useEffect, useState } from 'react';
import { Activity, Cpu, Database, Globe, RefreshCw } from 'lucide-react';
import { callIpc, formatTime, statusBadgeClass, statusLabel } from '../lib/ipc';

interface Props {
  onNavigate(page: string): void;
}

export function DashboardPage({ onNavigate }: Props) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const snapshot = await callIpc<any>((b) => b.getDashboard());
      setData(snapshot);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const runQuickDiagnostic = async () => {
    try {
      await callIpc((b) =>
        b.createTask({ title: '快速系统自检', kind: 'system_diagnostic', inputPayload: {} }),
      );
      setTimeout(() => void load(), 300);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div>
      {error && <div className="banner banner-danger">{error}</div>}

      <div className="banner banner-info">
        当前处于 <strong>第一阶段（软件骨架）</strong>：本地 SQLite 数据中心、独立 Agent 核心、模型 API
        连通性测试与 Edge 基础控制已就绪。抖音自主观看与视频多模态学习将在第二阶段开发。
      </div>

      <div className="grid-4">
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="stat-label">数据库状态 (SQLite)</div>
          <div className="stat-value">{data?.dbReady ? '已就绪' : '检查中'}</div>
          <div className="stat-sub">Schema 版本 v{data?.dbSchemaVersion ?? '—'}</div>
        </div>
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="stat-label">Edge 浏览器</div>
          <div className="stat-value">{data?.browser?.running ? '运行中' : '未启动'}</div>
          <div className="stat-sub">
            {data?.browser?.browserType ? `类型: ${data.browser.browserType}` : '复用本机 Edge / Chrome'}
          </div>
        </div>
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="stat-label">今日 Token 用量</div>
          <div className="stat-value">{data?.usageToday?.totalTokens ?? 0}</div>
          <div className="stat-sub">
            预算上限 {data?.usageToday?.dailyBudget ?? 0} · 调用 {data?.usageToday?.callCount ?? 0} 次
          </div>
        </div>
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="stat-label">已配置模型</div>
          <div className="stat-value">{data?.counts?.modelsConfigured ?? 0}</div>
          <div className="stat-sub">长期记忆 {data?.counts?.memories ?? 0} · 笔记 {data?.counts?.notes ?? 0}</div>
        </div>
      </div>

      <div className="grid-2" style={{ marginTop: 14 }}>
        <div className="card">
          <div className="card-title">
            <span>当前激活人格</span>
            <button className="btn btn-sm" onClick={() => onNavigate('persona')}>
              管理人格与兴趣
            </button>
          </div>
          {data?.activePersona ? (
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{data.activePersona.name}</div>
              <div style={{ color: 'var(--text-secondary)', marginTop: 4 }}>
                {data.activePersona.bio || '尚未填写简介'}
              </div>
              <div style={{ marginTop: 10 }}>
                <span className="badge badge-accent">语气：{data.activePersona.tone}</span>
              </div>
            </div>
          ) : (
            <div className="empty-state">尚未加载人格数据</div>
          )}
        </div>

        <div className="card">
          <div className="card-title">
            <span>快捷操作</span>
            <button className="btn btn-sm" onClick={() => void load()} disabled={loading}>
              <RefreshCw size={13} /> 刷新
            </button>
          </div>
          <div className="row-actions">
            <button className="btn btn-primary" onClick={() => void runQuickDiagnostic()}>
              <Activity size={14} /> 运行系统自检
            </button>
            <button className="btn" onClick={() => onNavigate('douyin')}>
              <Globe size={14} /> 打开 Edge 控制台
            </button>
            <button className="btn" onClick={() => onNavigate('models')}>
              <Cpu size={14} /> 配置模型 API
            </button>
            <button className="btn" onClick={() => onNavigate('diagnostics')}>
              <Database size={14} /> 诊断与日志
            </button>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span>最近任务</span>
          <button className="btn btn-sm" onClick={() => onNavigate('tasks')}>
            查看全部
          </button>
        </div>
        {data?.recentTasks?.length > 0 ? (
          <table className="table">
            <thead>
              <tr>
                <th>任务名称</th>
                <th>类型</th>
                <th>状态</th>
                <th>Token</th>
                <th>创建时间</th>
              </tr>
            </thead>
            <tbody>
              {data.recentTasks.map((t: any) => (
                <tr key={t.id}>
                  <td>{t.title}</td>
                  <td className="mono">{t.kind}</td>
                  <td>
                    <span className={statusBadgeClass(t.status)}>{statusLabel(t.status)}</span>
                  </td>
                  <td>{t.tokensUsed}</td>
                  <td>{formatTime(t.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="empty-state">暂无任务记录。可点击「运行系统自检」或在「Agent 任务对话」中创建任务。</div>
        )}
      </div>
    </div>
  );
}
