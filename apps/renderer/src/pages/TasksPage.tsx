import { useEffect, useState } from 'react';
import { Pause, Play, RefreshCw, XCircle } from 'lucide-react';
import { callIpc, formatTime, statusBadgeClass, statusLabel } from '../lib/ipc';

export function TasksPage() {
  const [tasks, setTasks] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const list = await callIpc<any[]>((b) => b.listTasks());
      setTasks(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void load();
    if (!window.dafeiyu) return;
    const unsub = window.dafeiyu.onTaskUpdated(() => void load());
    return unsub;
  }, []);

  return (
    <div>
      {error && <div className="banner banner-danger">{error}</div>}
      <div className="card">
        <div className="card-title">
          <span>任务历史 ({tasks.length})</span>
          <button className="btn btn-sm" onClick={() => void load()}>
            <RefreshCw size={13} /> 刷新
          </button>
        </div>
        {tasks.length === 0 ? (
          <div className="empty-state">暂无任务历史。</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>任务名称</th>
                <th>类型</th>
                <th>状态</th>
                <th>重试</th>
                <th>Token</th>
                <th>创建时间</th>
                <th>控制</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((t) => (
                <tr key={t.id}>
                  <td>
                    <strong>{t.title}</strong>
                    {t.errorMessage && (
                      <div style={{ fontSize: 11.5, color: 'var(--danger)' }}>{t.errorMessage}</div>
                    )}
                  </td>
                  <td className="mono">{t.kind}</td>
                  <td>
                    <span className={statusBadgeClass(t.status)}>{statusLabel(t.status)}</span>
                  </td>
                  <td>{t.attempts}/{t.maxAttempts}</td>
                  <td>{t.tokensUsed}</td>
                  <td>{formatTime(t.createdAt)}</td>
                  <td>
                    <div className="row-actions">
                      {(t.status === 'pending' || t.status === 'running') && (
                        <button
                          className="btn btn-sm"
                          onClick={() =>
                            void callIpc((b) => b.pauseTask(t.id)).then(() => load())
                          }
                        >
                          <Pause size={12} />
                        </button>
                      )}
                      {t.status === 'paused' && (
                        <button
                          className="btn btn-sm"
                          onClick={() =>
                            void callIpc((b) => b.resumeTask(t.id)).then(() => load())
                          }
                        >
                          <Play size={12} />
                        </button>
                      )}
                      {t.status !== 'completed' && t.status !== 'cancelled' && (
                        <button
                          className="btn btn-sm btn-danger"
                          onClick={() =>
                            void callIpc((b) => b.cancelTask(t.id)).then(() => load())
                          }
                        >
                          <XCircle size={12} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
