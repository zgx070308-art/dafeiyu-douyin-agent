import { useEffect, useState } from 'react';
import { Send, RefreshCw } from 'lucide-react';
import { callIpc, formatTime, statusBadgeClass, statusLabel } from '../lib/ipc';

export function ChatPage() {
  const [prompt, setPrompt] = useState('');
  const [kind, setKind] = useState<'chat' | 'system_diagnostic' | 'browser_check'>('chat');
  const [tasks, setTasks] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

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
    const unsub = window.dafeiyu.onTaskUpdated(() => {
      void load();
    });
    return unsub;
  }, []);

  const submit = async () => {
    const trimmed = prompt.trim();
    if (kind === 'chat' && !trimmed) return;
    setSending(true);
    setError(null);
    try {
      await callIpc((b) =>
        b.createTask({
          title:
            kind === 'chat'
              ? trimmed.slice(0, 32)
              : kind === 'system_diagnostic'
                ? '对话触发：系统自检'
                : '对话触发：浏览器检查',
          kind,
          inputPayload: kind === 'chat' ? { prompt: trimmed } : {},
        }),
      );
      setPrompt('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      {error && <div className="banner banner-danger">{error}</div>}
      <div className="card">
        <div className="card-title">
          <span>创建 Agent 任务</span>
          <button className="btn btn-sm" onClick={() => void load()}>
            <RefreshCw size={13} /> 刷新状态
          </button>
        </div>
        <div className="form-row">
          <div className="field">
            <label>任务类型</label>
            <select
              className="select"
              value={kind}
              onChange={(e) => setKind(e.target.value as any)}
            >
              <option value="chat">模型对话（需先配置 API Key）</option>
              <option value="system_diagnostic">系统诊断（无需 API）</option>
              <option value="browser_check">浏览器状态检查（无需 API）</option>
            </select>
          </div>
          <div className="field">
            <label>提示</label>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', paddingTop: 6 }}>
              任务由独立 Agent 核心调度执行，自动注入当前人格与重要记忆。
            </div>
          </div>
        </div>
        <div className="field" style={{ marginBottom: 10 }}>
          <label>{kind === 'chat' ? '输入对话内容' : '可选备注（该类型无需填写内容）'}</label>
          <textarea
            className="textarea"
            placeholder={
              kind === 'chat'
                ? '例如：用三句话介绍一下你现在的运行模式。'
                : '点击下方按钮直接执行本地诊断或检查...'
            }
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                void submit();
              }
            }}
          />
        </div>
        <button className="btn btn-primary" onClick={() => void submit()} disabled={sending}>
          <Send size={14} /> 发送并执行任务
        </button>
      </div>

      <div className="card">
        <div className="card-title"><span>对话与执行流</span></div>
        {tasks.length === 0 ? (
          <div className="empty-state">尚无任务记录。</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {tasks.slice(0, 20).map((t) => (
              <div
                key={t.id}
                style={{
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 8,
                  padding: 12,
                  background: 'var(--bg-input)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <div>
                    <strong>{t.title}</strong>{' '}
                    <span className="mono" style={{ color: 'var(--text-muted)' }}>
                      ({t.kind})
                    </span>
                  </div>
                  <div className="row-actions">
                    <span className={statusBadgeClass(t.status)}>{statusLabel(t.status)}</span>
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {formatTime(t.createdAt)}
                    </span>
                  </div>
                </div>
                {t.errorMessage && (
                  <div style={{ color: 'var(--danger)', fontSize: 12.5 }}>{t.errorMessage}</div>
                )}
                {t.outputPayload && (
                  <pre
                    className="mono"
                    style={{
                      margin: 0,
                      whiteSpace: 'pre-wrap',
                      color: 'var(--text-secondary)',
                      maxHeight: 220,
                      overflow: 'auto',
                    }}
                  >
                    {typeof t.outputPayload.reply === 'string'
                      ? t.outputPayload.reply
                      : JSON.stringify(t.outputPayload, null, 2)}
                  </pre>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
