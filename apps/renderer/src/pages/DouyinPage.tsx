import { useEffect, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Eye,
  Play,
  Pause,
  Square,
  Globe,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { callIpc, formatTime } from '../lib/ipc';

export function DouyinPage() {
  const [browser, setBrowser] = useState<any>(null);
  const [autopilot, setAutopilot] = useState<any>(null);
  const [sessions, setSessions] = useState<any[]>([]);
  const [url, setUrl] = useState('https://www.douyin.com');
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [pageSummary, setPageSummary] = useState<any>(null);
  const [videoStatus, setVideoStatus] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [cfg, setCfg] = useState({
    targetVideoCount: 5,
    minWatchSec: 6,
    maxWatchSec: 20,
    captureFrames: true,
    autoSaveNotes: true,
    autoUpdateInterests: true,
    pauseBetweenVideosMs: 1500,
    maxTokensPerSession: 40000,
    stopOnCaptcha: true,
  });

  const refreshStatus = async () => {
    try {
      const [s, ap, sess] = await Promise.all([
        callIpc<any>((b) => b.getBrowserStatus()),
        callIpc<any>((b) => b.getAutopilotStatus()),
        callIpc<any[]>((b) => b.listAutopilotSessions()),
      ]);
      setBrowser(s);
      setAutopilot(ap);
      setSessions(sess);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void refreshStatus();
    if (!window.dafeiyu) return;
    const unsub = window.dafeiyu.onAutopilotUpdated((st) => {
      setAutopilot(st);
    });
    return unsub;
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await refreshStatus();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const apStatus = autopilot?.status ?? 'idle';
  const apActive = apStatus === 'running' || apStatus === 'paused';

  return (
    <div>
      <div className="banner banner-info">
        <strong>第二阶段自主观看与视频学习已接入：</strong>请先启动专用 Edge 并自行登录抖音，确认至少配置了一个支持文本（或图片输入）的模型 API。遇到人机验证或登录弹窗时，系统会自动暂停并提示人工处理，绝不提取 Cookie 或绕过验证。
      </div>

      {autopilot?.blockedReason && (
        <div className="banner banner-warn">
          <strong>已安全暂停：</strong>{autopilot.blockedReason}
        </div>
      )}
      {autopilot?.lastError && (
        <div className="banner banner-danger">
          <strong>自动驾驶错误：</strong>{autopilot.lastError}
        </div>
      )}
      {error && <div className="banner banner-danger">{error}</div>}

      <div className="card">
        <div className="card-title">
          <span>
            <Sparkles size={14} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
            抖音自主观看与视频学习控制台
          </span>
          <span
            className={
              apStatus === 'running'
                ? 'badge badge-accent'
                : apStatus === 'paused'
                  ? 'badge badge-warn'
                  : apStatus === 'completed'
                    ? 'badge badge-ok'
                    : 'badge badge-muted'
            }
          >
            状态: {apStatus}
          </span>
        </div>

        <div className="form-row">
          <div className="field">
            <label>目标观看数量</label>
            <input
              className="input"
              type="number"
              min={1}
              max={100}
              value={cfg.targetVideoCount}
              onChange={(e) => setCfg({ ...cfg, targetVideoCount: Number(e.target.value) || 1 })}
            />
          </div>
          <div className="field">
            <label>单次会话 Token 预算上限</label>
            <input
              className="input"
              type="number"
              min={500}
              max={500000}
              step={500}
              value={cfg.maxTokensPerSession}
              onChange={(e) => setCfg({ ...cfg, maxTokensPerSession: Number(e.target.value) || 40000 })}
            />
          </div>
        </div>

        <div className="form-row">
          <div className="field">
            <label>最少停留秒数</label>
            <input
              className="input"
              type="number"
              min={1}
              max={300}
              value={cfg.minWatchSec}
              onChange={(e) => setCfg({ ...cfg, minWatchSec: Number(e.target.value) || 6 })}
            />
          </div>
          <div className="field">
            <label>最多停留秒数</label>
            <input
              className="input"
              type="number"
              min={2}
              max={600}
              value={cfg.maxWatchSec}
              onChange={(e) => setCfg({ ...cfg, maxWatchSec: Number(e.target.value) || 20 })}
            />
          </div>
        </div>

        <div className="row-actions" style={{ marginBottom: 12, fontSize: 12.5 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              checked={cfg.captureFrames}
              onChange={(e) => setCfg({ ...cfg, captureFrames: e.target.checked })}
            />
            截取视频帧发给视觉模型
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              checked={cfg.autoSaveNotes}
              onChange={(e) => setCfg({ ...cfg, autoSaveNotes: e.target.checked })}
            />
            高价值自动生成学习笔记
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              checked={cfg.autoUpdateInterests}
              onChange={(e) => setCfg({ ...cfg, autoUpdateInterests: e.target.checked })}
            />
            根据匹配度微调兴趣权重
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              checked={cfg.stopOnCaptcha}
              onChange={(e) => setCfg({ ...cfg, stopOnCaptcha: e.target.checked })}
            />
            遇到验证弹窗自动暂停
          </label>
        </div>

        <div className="row-actions" style={{ marginBottom: 10 }}>
          <button
            className="btn btn-primary"
            disabled={busy || apActive || !browser?.running}
            onClick={() =>
              void run(async () => {
                await callIpc((b) => b.startAutopilot(cfg));
              })
            }
          >
            <Play size={14} /> 启动自主学习
          </button>
          {apStatus === 'running' && (
            <button
              className="btn"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await callIpc((b) => b.pauseAutopilot());
                })
              }
            >
              <Pause size={14} /> 暂停
            </button>
          )}
          {apStatus === 'paused' && (
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await callIpc((b) => b.resumeAutopilot());
                })
              }
            >
              <Play size={14} /> 恢复
            </button>
          )}
          <button
            className="btn btn-danger"
            disabled={busy || !apActive}
            onClick={() =>
              void run(async () => {
                await callIpc((b) => b.stopAutopilot());
              })
            }
          >
            <Square size={14} /> 停止会话
          </button>
        </div>

        {autopilot && (
          <div className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            已观看: {autopilot.videosWatched} · 分析入库: {autopilot.analysesSaved} · 学习笔记:{' '}
            {autopilot.notesSaved} · 本次 Token: {autopilot.tokensUsed}
            {autopilot.currentVideoTitle ? ` · 当前: ${autopilot.currentVideoTitle}` : ''}
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-title">
          <span>浏览器控制（Edge 优先 / Chrome 备用）</span>
          <span className={browser?.running ? 'badge badge-ok' : 'badge badge-muted'}>
            {browser?.running ? `运行中 (${browser.browserType})` : '未启动'}
          </span>
        </div>

        <div className="row-actions" style={{ marginBottom: 12 }}>
          <button
            className="btn btn-primary"
            disabled={busy || browser?.running}
            onClick={() =>
              void run(async () => {
                await callIpc((b) => b.launchBrowser());
              })
            }
          >
            <Play size={14} /> 启动专用 Edge
          </button>
          <button
            className="btn btn-danger"
            disabled={busy || !browser?.running}
            onClick={() =>
              void run(async () => {
                await callIpc((b) => b.closeBrowser());
                setScreenshot(null);
              })
            }
          >
            <Square size={14} /> 关闭浏览器
          </button>
          <button className="btn" disabled={busy} onClick={() => void refreshStatus()}>
            <RefreshCw size={14} /> 刷新状态
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input
            className="input"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.douyin.com"
          />
          <button
            className="btn"
            disabled={busy || !browser?.running}
            onClick={() =>
              void run(async () => {
                await callIpc((b) => b.navigateBrowser(url));
              })
            }
          >
            <Globe size={14} /> 导航
          </button>
        </div>

        <div className="row-actions">
          <button
            className="btn"
            disabled={busy || !browser?.running}
            onClick={() =>
              void run(async () => {
                const base64 = await callIpc<string>((b) => b.screenshotBrowser());
                setScreenshot(`data:image/png;base64,${base64}`);
              })
            }
          >
            <Camera size={14} /> 截取画面
          </button>
          <button
            className="btn"
            disabled={busy || !browser?.running}
            onClick={() =>
              void run(async () => {
                const summary = await callIpc<any>((b) => b.readBrowserPage());
                setPageSummary(summary);
                const vs = await callIpc<any>((b) => b.getVideoStatus());
                setVideoStatus(vs);
              })
            }
          >
            <Eye size={14} /> 读取页面与视频状态
          </button>
          <button
            className="btn"
            disabled={busy || !browser?.running}
            onClick={() =>
              void run(async () => {
                await callIpc((b) => b.switchVideo('prev'));
              })
            }
          >
            <ChevronUp size={14} /> 上一个视频
          </button>
          <button
            className="btn"
            disabled={busy || !browser?.running}
            onClick={() =>
              void run(async () => {
                await callIpc((b) => b.switchVideo('next'));
              })
            }
          >
            <ChevronDown size={14} /> 下一个视频
          </button>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-title"><span>实时截图预览</span></div>
          <div className="screenshot-box">
            {screenshot ? (
              <img src={screenshot} alt="浏览器截图" />
            ) : (
              <span style={{ color: 'var(--text-muted)' }}>启动浏览器并点击「截取画面」</span>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-title"><span>视频播放状态 & 页面摘要</span></div>
          {videoStatus ? (
            <div style={{ marginBottom: 12 }}>
              <span className={videoStatus.found ? 'badge badge-ok' : 'badge badge-muted'}>
                {videoStatus.found
                  ? videoStatus.paused
                    ? '已找到视频 · 暂停中'
                    : '已找到视频 · 播放中'
                  : '当前页面未检测到 <video> 元素'}
              </span>
              {videoStatus.found && (
                <div className="mono" style={{ marginTop: 6, color: 'var(--text-secondary)' }}>
                  进度 {videoStatus.currentTime}s / {videoStatus.duration}s · 静音:{' '}
                  {videoStatus.muted ? '是' : '否'}
                </div>
              )}
            </div>
          ) : null}

          {pageSummary ? (
            <pre
              className="mono"
              style={{
                margin: 0,
                whiteSpace: 'pre-wrap',
                maxHeight: 340,
                overflow: 'auto',
                color: 'var(--text-secondary)',
              }}
            >
              {JSON.stringify(pageSummary, null, 2)}
            </pre>
          ) : (
            <div className="empty-state">尚未读取页面信息。</div>
          )}
        </div>
      </div>

      {sessions.length > 0 && (
        <div className="card">
          <div className="card-title"><span>历史自动驾驶会话 ({sessions.length})</span></div>
          <table className="table">
            <thead>
              <tr>
                <th>开始时间</th>
                <th>状态</th>
                <th>观看/目标</th>
                <th>笔记数</th>
                <th>Token</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id}>
                  <td>{formatTime(s.startedAt)}</td>
                  <td><span className="badge badge-muted">{s.status}</span></td>
                  <td>{s.videosWatched}/{s.targetVideoCount}</td>
                  <td>{s.notesSaved}</td>
                  <td>{s.tokensUsed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
