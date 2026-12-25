import { useEffect, useState } from 'react';
import { CheckCircle2, Plus, Trash2, Zap } from 'lucide-react';
import { callIpc, formatTime } from '../lib/ipc';

export function ModelsPage() {
  const [models, setModels] = useState<any[]>([]);
  const [usage, setUsage] = useState<any>(null);
  const [settings, setSettings] = useState<any>(null);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: 'Gemini Flash',
    provider: 'gemini' as 'gemini' | 'openai_compatible',
    baseUrl: 'https://generativelanguage.googleapis.com',
    modelName: 'gemini-2.5-flash',
    supportsVision: true,
    inputPricePer1M: '0.1',
    outputPricePer1M: '0.4',
    apiKey: '',
    isDefault: true,
  });
  const [testResult, setTestResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);

  const load = async () => {
    try {
      const [m, u, s] = await Promise.all([
        callIpc<any[]>((b) => b.listModels()),
        callIpc<any>((b) => b.getUsageSummary()),
        callIpc<any>((b) => b.getSettings()),
      ]);
      setModels(m);
      setUsage(u);
      setSettings(s);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const switchProvider = (provider: 'gemini' | 'openai_compatible') => {
    setForm((prev) => ({
      ...prev,
      provider,
      baseUrl:
        provider === 'gemini'
          ? 'https://generativelanguage.googleapis.com'
          : 'https://api.openai.com',
      modelName: provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini',
    }));
  };

  const save = async () => {
    setError(null);
    try {
      await callIpc((b) =>
        b.saveModel({
          name: form.name,
          provider: form.provider,
          baseUrl: form.baseUrl,
          modelName: form.modelName,
          supportsVision: form.supportsVision,
          inputPricePer1M: Number(form.inputPricePer1M) || 0,
          outputPricePer1M: Number(form.outputPricePer1M) || 0,
          apiKey: form.apiKey || undefined,
          isDefault: form.isDefault,
        }),
      );
      setForm((prev) => ({ ...prev, apiKey: '' }));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };


  const saveRoutingSettings = async () => {
    if (!settings) return;
    setError(null);
    setSettingsNotice(null);
    try {
      const updated = await callIpc<any>((b) =>
        b.updateSettings({
          preferredBrowser: settings.preferredBrowser,
          dailyTokenBudget: Number(settings.dailyTokenBudget) || 200000,
          maxConcurrentTasks: Number(settings.maxConcurrentTasks) || 2,
          defaultModelSlot: settings.defaultModelSlot,
        }),
      );
      setSettings(updated);
      setSettingsNotice('任务模型路由与全局预算设置已保存。');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const test = async (id: string, checkVision: boolean) => {
    setTestingId(id);
    setError(null);
    setTestResult(null);
    try {
      const res = await callIpc<any>((b) => b.testModel({ id, checkVision }));
      setTestResult(res);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div>
      <div className="banner banner-warn">
        <strong>安全与合规说明：</strong>API Key 经系统安全存储（Windows DPAPI / 本地加密）后写入数据库，不会出现在日志或明文配置文件中。<strong>Google AI Plus 客户端会员不可直接作为普通 API 接口使用，本软件不会提取任何客户端凭据。</strong>
      </div>

      {error && <div className="banner banner-danger">{error}</div>}
      {testResult && (
        <div className={testResult.ok ? 'banner banner-info' : 'banner banner-danger'}>
          {testResult.ok ? (
            <>
              <CheckCircle2 size={14} style={{ verticalAlign: 'text-bottom', marginRight: 5 }} />
              连通性测试通过：{testResult.modelName}（{testResult.latencyMs}ms）· 回复：
              {testResult.replyPreview}
              {testResult.visionChecked
                ? ` · 图片输入能力：${testResult.visionSupported ? '支持' : '不支持'}`
                : ''}
            </>
          ) : (
            <>连通性测试失败：{testResult.errorMessage}</>
          )}
        </div>
      )}

      <div className="card">
        <div className="card-title"><span>添加 / 更新模型配置</span></div>
        <div className="form-row">
          <div className="field">
            <label>配置名称</label>
            <input
              className="input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="field">
            <label>接口类型</label>
            <select
              className="select"
              value={form.provider}
              onChange={(e) => switchProvider(e.target.value as any)}
            >
              <option value="gemini">Gemini API</option>
              <option value="openai_compatible">OpenAI 兼容接口</option>
            </select>
          </div>
        </div>
        <div className="form-row">
          <div className="field">
            <label>API Base URL</label>
            <input
              className="input mono"
              value={form.baseUrl}
              onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
            />
          </div>
          <div className="field">
            <label>模型名称</label>
            <input
              className="input mono"
              value={form.modelName}
              onChange={(e) => setForm({ ...form, modelName: e.target.value })}
            />
          </div>
        </div>
        <div className="form-row">
          <div className="field">
            <label>API Key（仅加密存储，不会回显明文）</label>
            <input
              className="input mono"
              type="password"
              placeholder="输入后点击保存..."
              value={form.apiKey}
              onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
            />
          </div>
          <div className="form-row" style={{ marginBottom: 0 }}>
            <div className="field">
              <label>输入单价 ($/1M Tokens)</label>
              <input
                className="input"
                type="number"
                step="0.01"
                value={form.inputPricePer1M}
                onChange={(e) => setForm({ ...form, inputPricePer1M: e.target.value })}
              />
            </div>
            <div className="field">
              <label>输出单价 ($/1M Tokens)</label>
              <input
                className="input"
                type="number"
                step="0.01"
                value={form.outputPricePer1M}
                onChange={(e) => setForm({ ...form, outputPricePer1M: e.target.value })}
              />
            </div>
          </div>
        </div>
        <div className="row-actions" style={{ marginBottom: 12 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
            <input
              type="checkbox"
              checked={form.supportsVision}
              onChange={(e) => setForm({ ...form, supportsVision: e.target.checked })}
            />
            声明支持图片输入
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
            <input
              type="checkbox"
              checked={form.isDefault}
              onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
            />
            设为默认模型
          </label>
        </div>
        <button className="btn btn-primary" onClick={() => void save()}>
          <Plus size={14} /> 保存模型配置
        </button>
      </div>

      <div className="card">
        <div className="card-title"><span>已配置模型 ({models.length})</span></div>
        {models.length === 0 ? (
          <div className="empty-state">尚未添加模型配置。</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>名称</th>
                <th>类型 / 模型</th>
                <th>API Key</th>
                <th>视觉</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {models.map((m) => (
                <tr key={m.id}>
                  <td>
                    <strong>{m.name}</strong>{' '}
                    {m.isDefault && <span className="badge badge-accent">默认</span>}
                  </td>
                  <td className="mono">
                    {m.provider} / {m.modelName}
                  </td>
                  <td className="mono">{m.hasApiKey ? m.apiKeyHint : '未配置'}</td>
                  <td>{m.supportsVision ? '是' : '否'}</td>
                  <td>
                    <div className="row-actions">
                      <button
                        className="btn btn-sm"
                        disabled={testingId === m.id}
                        onClick={() => void test(m.id, false)}
                      >
                        <Zap size={12} /> 测试连通性
                      </button>
                      <button
                        className="btn btn-sm"
                        disabled={testingId === m.id}
                        onClick={() => void test(m.id, true)}
                      >
                        检测视觉
                      </button>
                      <button
                        className="btn btn-sm btn-danger"
                        onClick={() =>
                          void callIpc((b) => b.deleteModel(m.id)).then(() => load())
                        }
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>


      {settings && (
        <div className="card">
          <div className="card-title"><span>按任务分配模型 & 全局运行预算</span></div>
          {settingsNotice && <div className="banner banner-info">{settingsNotice}</div>}
          <div className="form-row">
            {(['default', 'chat', 'vision', 'planning', 'summary'] as const).map((slot) => (
              <div className="field" key={slot}>
                <label>
                  {{
                    default: '默认兜底模型',
                    chat: '任务对话 (chat)',
                    vision: '视觉分析 (vision)',
                    planning: '规划调度 (planning)',
                    summary: '文本摘要 (summary)',
                  }[slot]}
                </label>
                <select
                  className="select"
                  value={settings.defaultModelSlot?.[slot] ?? ''}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      defaultModelSlot: {
                        ...settings.defaultModelSlot,
                        [slot]: e.target.value || null,
                      },
                    })
                  }
                >
                  <option value="">跟随默认模型</option>
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.modelName})
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <div className="field">
              <label>首选本机浏览器</label>
              <select
                className="select"
                value={settings.preferredBrowser ?? 'edge'}
                onChange={(e) => setSettings({ ...settings, preferredBrowser: e.target.value })}
              >
                <option value="edge">Microsoft Edge（推荐）</option>
                <option value="chrome">Google Chrome（备用）</option>
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label>每日全局 Token 预算上限</label>
              <input
                className="input"
                type="number"
                min={0}
                step={5000}
                value={settings.dailyTokenBudget ?? 200000}
                onChange={(e) =>
                  setSettings({ ...settings, dailyTokenBudget: Number(e.target.value) || 0 })
                }
              />
            </div>
            <div className="field">
              <label>Agent 最大并发任务数 (1–5)</label>
              <input
                className="input"
                type="number"
                min={1}
                max={5}
                value={settings.maxConcurrentTasks ?? 2}
                onChange={(e) =>
                  setSettings({ ...settings, maxConcurrentTasks: Number(e.target.value) || 1 })
                }
              />
            </div>
          </div>
          <button className="btn btn-primary" onClick={() => void saveRoutingSettings()}>
            保存路由与预算设置
          </button>
        </div>
      )}

      <div className="card">
        <div className="card-title">
          <span>Token 与费用统计（今日）</span>
          <span className="mono" style={{ color: 'var(--text-secondary)' }}>
            总 Token: {usage?.totalTokens ?? 0} · 估算费用: $
            {(usage?.estimatedCostUsd ?? 0).toFixed(5)} · 调用: {usage?.callCount ?? 0} 次
          </span>
        </div>
        {usage?.recent?.length > 0 ? (
          <table className="table">
            <thead>
              <tr>
                <th>时间</th>
                <th>模型</th>
                <th>Token</th>
                <th>延迟</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {usage.recent.slice(0, 15).map((r: any) => (
                <tr key={r.id}>
                  <td>{formatTime(r.createdAt)}</td>
                  <td className="mono">{r.modelName}</td>
                  <td>{r.totalTokens}</td>
                  <td>{r.latencyMs}ms</td>
                  <td>
                    <span className={r.success ? 'badge badge-ok' : 'badge badge-danger'}>
                      {r.success ? '成功' : '失败'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="empty-state">暂无模型调用记录。</div>
        )}
      </div>
    </div>
  );
}
