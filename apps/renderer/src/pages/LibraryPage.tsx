import { useEffect, useState } from 'react';
import { Download, Plus, Trash2 } from 'lucide-react';
import { callIpc, formatTime } from '../lib/ipc';

export function LibraryPage() {
  const [videos, setVideos] = useState<any[]>([]);
  const [analyses, setAnalyses] = useState<any[]>([]);
  const [notes, setNotes] = useState<any[]>([]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tags, setTags] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    try {
      const [v, a, n] = await Promise.all([
        callIpc<any[]>((b) => b.listVideos()),
        callIpc<any[]>((b) => b.listAnalyses()),
        callIpc<any[]>((b) => b.listNotes()),
      ]);
      setVideos(v);
      setAnalyses(a);
      setNotes(n);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const doExport = async (target: 'notes' | 'analyses' | 'videos', format: 'markdown' | 'csv') => {
    setError(null);
    setNotice(null);
    try {
      const res = await callIpc<{ exported: boolean; filePath: string | null }>((b) =>
        b.exportLibrary({ target, format }),
      );
      if (res.exported && res.filePath) {
        setNotice(`已导出至：${res.filePath}`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const addNote = async () => {
    if (!title.trim() || !content.trim()) return;
    setError(null);
    try {
      await callIpc((b) =>
        b.saveNote({
          title: title.trim(),
          content: content.trim(),
          tags: tags
            .split(/[,，]/)
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      );
      setTitle('');
      setContent('');
      setTags('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div>
      {error && <div className="banner banner-danger">{error}</div>}
      {notice && <div className="banner banner-info">{notice}</div>}
      <div className="card">
        <div className="card-title"><span>新增学习笔记</span></div>
        <div className="form-row">
          <div className="field">
            <label>笔记标题</label>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="field">
            <label>标签（逗号分隔）</label>
            <input
              className="input"
              placeholder="AI, 工作流, 抖音"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
            />
          </div>
        </div>
        <div className="field" style={{ marginBottom: 10 }}>
          <label>笔记内容</label>
          <textarea
            className="textarea"
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
        </div>
        <button className="btn btn-primary" onClick={() => void addNote()}>
          <Plus size={14} /> 保存笔记
        </button>
      </div>

      <div className="card">
        <div className="card-title"><span>视频分析结果 ({analyses.length})</span>
          <div className="row-actions">
            <button className="btn btn-sm" onClick={() => void doExport('analyses', 'markdown')}><Download size={12} /> 导出 MD</button>
            <button className="btn btn-sm" onClick={() => void doExport('analyses', 'csv')}><Download size={12} /> 导出 CSV</button>
          </div></div>
        {analyses.length === 0 ? (
          <div className="empty-state">暂无视频分析结果。可在「抖音自动驾驶」启动学习会话后自动生成。</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>视频 / 作者</th>
                <th>摘要</th>
                <th>要点</th>
                <th>兴趣匹配</th>
                <th>分析时间</th>
              </tr>
            </thead>
            <tbody>
              {analyses.map((a) => (
                <tr key={a.id}>
                  <td>
                    <strong>{a.videoTitle || '抖音视频'}</strong>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{a.author || '未知作者'}</div>
                  </td>
                  <td style={{ color: 'var(--text-secondary)' }}>{a.summary}</td>
                  <td>{a.keyPoints?.join('；') || '—'}</td>
                  <td>
                    <span className="badge badge-accent">
                      {a.interestMatchScore !== null ? a.interestMatchScore.toFixed(2) : '—'}
                    </span>
                  </td>
                  <td>{formatTime(a.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <div className="card-title"><span>学习笔记列表 ({notes.length})</span>
          <div className="row-actions">
            <button className="btn btn-sm" onClick={() => void doExport('notes', 'markdown')}><Download size={12} /> 导出 MD</button>
            <button className="btn btn-sm" onClick={() => void doExport('notes', 'csv')}><Download size={12} /> 导出 CSV</button>
          </div></div>
        {notes.length === 0 ? (
          <div className="empty-state">暂无学习笔记。</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>标题</th>
                <th>内容预览</th>
                <th>标签</th>
                <th>更新时间</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {notes.map((n) => (
                <tr key={n.id}>
                  <td><strong>{n.title}</strong></td>
                  <td style={{ color: 'var(--text-secondary)' }}>{n.content.slice(0, 120)}</td>
                  <td>
                    {n.tags?.map((tg: string) => (
                      <span key={tg} className="badge badge-muted" style={{ marginRight: 4 }}>
                        {tg}
                      </span>
                    ))}
                  </td>
                  <td>{formatTime(n.updatedAt)}</td>
                  <td>
                    <button
                      className="btn btn-sm btn-danger"
                      onClick={() =>
                        void callIpc((b) => b.deleteNote(n.id)).then(() => load())
                      }
                    >
                      <Trash2 size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <div className="card-title"><span>视频观看记录 ({videos.length})</span>
          <div className="row-actions">
            <button className="btn btn-sm" onClick={() => void doExport('videos', 'markdown')}><Download size={12} /> 导出 MD</button>
            <button className="btn btn-sm" onClick={() => void doExport('videos', 'csv')}><Download size={12} /> 导出 CSV</button>
          </div></div>
        {videos.length === 0 ? (
          <div className="empty-state">暂无观看记录。</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>标题</th>
                <th>作者</th>
                <th>状态</th>
                <th>观看时间</th>
              </tr>
            </thead>
            <tbody>
              {videos.map((v) => (
                <tr key={v.id}>
                  <td>{v.title}</td>
                  <td>{v.author}</td>
                  <td><span className="badge badge-muted">{v.status}</span></td>
                  <td>{formatTime(v.watchedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
