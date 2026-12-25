import { useEffect, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import { callIpc } from '../lib/ipc';

export function PersonaPage() {
  const [persona, setPersona] = useState<any>({
    name: '大肥鱼 · 默认人格',
    nickname: '大肥鱼',
    bio: '',
    tone: '冷静、好奇、简洁',
    language: 'zh-CN',
    systemPrompt: '',
    isActive: true,
  });
  const [interests, setInterests] = useState<any[]>([]);
  const [topic, setTopic] = useState('');
  const [weight, setWeight] = useState('0.7');
  const [keywords, setKeywords] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const [ps, ins] = await Promise.all([
        callIpc<any[]>((b) => b.listPersonas()),
        callIpc<any[]>((b) => b.listInterests()),
      ]);
      if (ps.length > 0) setPersona(ps[0]);
      setInterests(ins);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const savePersona = async () => {
    setError(null);
    setNotice(null);
    try {
      const saved = await callIpc<any>((b) => b.savePersona({ ...persona, isActive: true }));
      setPersona(saved);
      setNotice('人格卡已保存至 SQLite 数据中心。');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const addInterest = async () => {
    if (!topic.trim()) return;
    setError(null);
    try {
      await callIpc((b) =>
        b.saveInterest({
          topic: topic.trim(),
          weight: Number(weight) || 0.5,
          keywords: keywords
            .split(/[,，]/)
            .map((s) => s.trim())
            .filter(Boolean),
          notes: '',
        }),
      );
      setTopic('');
      setKeywords('');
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
        <div className="card-title"><span>人格卡设置</span></div>
        <div className="form-row">
          <div className="field">
            <label>人格名称</label>
            <input
              className="input"
              value={persona.name}
              onChange={(e) => setPersona({ ...persona, name: e.target.value })}
            />
          </div>
          <div className="field">
            <label>昵称</label>
            <input
              className="input"
              value={persona.nickname}
              onChange={(e) => setPersona({ ...persona, nickname: e.target.value })}
            />
          </div>
        </div>
        <div className="form-row">
          <div className="field">
            <label>表达语气</label>
            <input
              className="input"
              value={persona.tone}
              onChange={(e) => setPersona({ ...persona, tone: e.target.value })}
            />
          </div>
          <div className="field">
            <label>简介</label>
            <input
              className="input"
              value={persona.bio}
              onChange={(e) => setPersona({ ...persona, bio: e.target.value })}
            />
          </div>
        </div>
        <div className="field" style={{ marginBottom: 12 }}>
          <label>System Prompt</label>
          <textarea
            className="textarea"
            value={persona.systemPrompt}
            onChange={(e) => setPersona({ ...persona, systemPrompt: e.target.value })}
          />
        </div>
        <button className="btn btn-primary" onClick={() => void savePersona()}>
          <Save size={14} /> 保存人格卡
        </button>
      </div>

      <div className="card">
        <div className="card-title"><span>兴趣画像管理 ({interests.length})</span></div>
        <div className="form-row">
          <div className="field">
            <label>兴趣主题</label>
            <input
              className="input"
              placeholder="例如：人工智能、科技数码、效率工具"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
          </div>
          <div className="field">
            <label>权重 (0 ~ 1)</label>
            <input
              className="input"
              type="number"
              min="0"
              max="1"
              step="0.05"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
            />
          </div>
        </div>
        <div className="field" style={{ marginBottom: 10 }}>
          <label>关键词（逗号分隔）</label>
          <input
            className="input"
            placeholder="Agent, LLM, 开源项目"
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
          />
        </div>
        <button className="btn" onClick={() => void addInterest()} style={{ marginBottom: 14 }}>
          <Plus size={14} /> 添加兴趣主题
        </button>

        {interests.length === 0 ? (
          <div className="empty-state">尚未添加兴趣主题。</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>主题</th>
                <th>权重</th>
                <th>关键词</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {interests.map((item) => (
                <tr key={item.id}>
                  <td><strong>{item.topic}</strong></td>
                  <td>{Number(item.weight).toFixed(2)}</td>
                  <td>{item.keywords.join('、') || '—'}</td>
                  <td>
                    <button
                      className="btn btn-sm btn-danger"
                      onClick={() =>
                        void callIpc((b) => b.deleteInterest(item.id)).then(() => load())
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
