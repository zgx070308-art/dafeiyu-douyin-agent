import { useEffect, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { callIpc, formatTime } from '../lib/ipc';

export function DiagnosticsPage() {
  const [diag, setDiag] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [level, setLevel] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = async (lv = level) => {
    try {
      const [d, l] = await Promise.all([
        callIpc<any>((b) => b.getDiagnostics()),
        callIpc<any[]>((b) => b.listLogs({ level: lv || undefined, limit: 120 })),
      ]);
      setDiag(d);
      setLogs(l);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void load('');
  }, []);

  return (
    <div>
      {error && <div className="banner banner-danger">{error}</div>}
      <div className="grid-2">
        <div className="card">
          <div className="card-title">
            <span>运行环境诊断</span>
            <button className="btn btn-sm" onClick={() => void load()}>
              <RefreshCw size={13} /> 重新检测
            </button>
          </div>
          {diag ? (
            <table className="table">
              <tbody>
                <tr><td>系统平台</td><td className="mono">{diag.platform} / {diag.arch}</td></tr>
                <tr><td>Node / Electron</td><td className="mono">{diag.nodeVersion} / {diag.electronVersion ?? '—'}</td></tr>
                <tr><td>内存占用 (RSS)</td><td className="mono">{diag.memoryMb.rss} MB (Heap {diag.memoryMb.heapUsed} MB)</td></tr>
                <tr><td>SQLite 状态</td><td className="mono">{diag.db.ready ? '正常' : '异常'} · v{diag.db.schemaVersion} · {(diag.db.sizeBytes / 1024).toFixed(1)} KB</td></tr>
                <tr><td>Edge 检测路径</td><td className="mono">{diag.browser.edgePath ?? '未检测到本机 Edge'}</td></tr>
                <tr><td>Chrome 备用路径</td><td className="mono">{diag.browser.chromePath ?? '未检测到本机 Chrome'}</td></tr>
                <tr><td>系统安全存储 (DPAPI)</td><td className="mono">{diag.secureStorageAvailable ? '已启用' : '降级为本地 AES-256-GCM'}</td></tr>
              </tbody>
            </table>
          ) : (
            <div className="empty-state">加载诊断信息中...</div>
          )}
        </div>

        <div className="card">
          <div className="card-title"><span>数据库路径 & 安全策略</span></div>
          <div className="mono" style={{ color: 'var(--text-secondary)', wordBreak: 'break-all', marginBottom: 10 }}>
            {diag?.db?.path ?? '—'}
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--text-secondary)', fontSize: 12.5 }}>
            <li>所有写入采用 temp + fsync + rename 原子提交，避免异常退出损坏数据库。</li>
            <li>Schema 版本迁移前自动生成 <span className="mono">.bak</span> 备份文件。</li>
            <li>所有日志在入库前经过密钥脱敏过滤。</li>
            <li>Renderer 进程已禁用 Node.js 直连，全部 IPC 经 Zod 严格校验。</li>
          </ul>
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span>运行日志 ({logs.length})</span>
          <div className="row-actions">
            <select
              className="select"
              style={{ width: 130 }}
              value={level}
              onChange={(e) => {
                setLevel(e.target.value);
                void load(e.target.value);
              }}
            >
              <option value="">全部级别</option>
              <option value="info">INFO</option>
              <option value="warn">WARN</option>
              <option value="error">ERROR</option>
              <option value="debug">DEBUG</option>
            </select>
            <button
              className="btn btn-sm btn-danger"
              onClick={() => void callIpc((b) => b.clearLogs()).then(() => load())}
            >
              <Trash2 size={12} /> 清空日志
            </button>
          </div>
        </div>
        {logs.length === 0 ? (
          <div className="empty-state">暂无日志。</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>时间</th>
                <th>级别</th>
                <th>模块</th>
                <th>内容</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="mono" style={{ whiteSpace: 'nowrap' }}>{formatTime(l.createdAt)}</td>
                  <td>
                    <span
                      className={
                        l.level === 'error'
                          ? 'badge badge-danger'
                          : l.level === 'warn'
                            ? 'badge badge-warn'
                            : 'badge badge-muted'
                      }
                    >
                      {l.level.toUpperCase()}
                    </span>
                  </td>
                  <td className="mono">{l.source}</td>
                  <td>{l.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
