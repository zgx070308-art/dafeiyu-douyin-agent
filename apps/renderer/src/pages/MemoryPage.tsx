import { useEffect, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { callIpc, formatTime } from '../lib/ipc';

export function MemoryPage() {
  const [items, setItems] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('observation');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [importance, setImportance] = useState('3');
  const [error, setError] = useState<string | null>(null);

  const load = async (q = query) => {
    try {
      const list = await callIpc<any[]>((b) => b.listMemories({ query: q || undefined, limit: 100 }));
      setItems(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void load('');
  }, []);

  const add = async () => {
    if (!title.trim() || !content.trim()) return;
    setError(null);
    try {
      await callIpc((b) =>
        b.saveMemory({
          category,
          title: title.trim(),
          content: content.trim(),
          tags: [],
          importance: Number(importance) || 3,
        }),
      );
      setTitle('');
      setContent('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div>
      {error && <div className="banner banner-danger">{error}</div>}
      <div className="card">
        <div className="card-title"><span>新增长期记忆</span></div>
        <div className="form-row">
          <div className="field">
            <label>记忆标题</label>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="form-row" style={{ marginBottom: 0 }}>
            <div className="field">
              <label>分类</label>
              <select
                className="select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="preference">preference (偏好)</option>
                <option value="fact">fact (事实)</option>
                <option value="observation">observation (观察)</option>
                <option value="learning">learning (学习)</option>
                <option value="constraint">constraint (约束)</option>
              </select>
            </div>
            <div className="field">
              <label>重要度 (1-5)</label>
              <input
                className="input"
                type="number"
                min="1"
                max="5"
                value={importance}
                onChange={(e) => setImportance(e.target.value)}
              />
            </div>
          </div>
        </div>
        <div className="field" style={{ marginBottom: 10 }}>
          <label>内容</label>
          <textarea
            className="textarea"
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
        </div>
        <button className="btn btn-primary" onClick={() => void add()}>
          <Plus size={14} /> 保存记忆
        </button>
      </div>

      <div className="card">
        <div className="card-title">
          <span>长期记忆库 ({items.length})</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              className="input"
              style={{ width: 220 }}
              placeholder="搜索记忆..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button className="btn btn-sm" onClick={() => void load(query)}>
              <Search size={13} /> 搜索
            </button>
          </div>
        </div>
        {items.length === 0 ? (
          <div className="empty-state">暂无匹配记忆。</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>分类</th>
                <th>标题</th>
                <th>内容</th>
                <th>重要度</th>
                <th>更新时间</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((m) => (
                <tr key={m.id}>
                  <td><span className="badge badge-muted">{m.category}</span></td>
                  <td><strong>{m.title}</strong></td>
                  <td style={{ color: 'var(--text-secondary)' }}>{m.content}</td>
                  <td>{m.importance}/5</td>
                  <td>{formatTime(m.updatedAt)}</td>
                  <td>
                    <button
                      className="btn btn-sm btn-danger"
                      onClick={() =>
                        void callIpc((b) => b.deleteMemory(m.id)).then(() => load())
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
    </div>
  );
}
