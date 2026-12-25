import { describe, it, expect } from 'vitest';
import { detectInstalledBrowsers } from './detect';
import { BrowserEngine } from './engine';

describe('@dafeiyu/browser-engine', () => {
  it('returns structured browser detection without throwing', () => {
    const detected = detectInstalledBrowsers();
    expect(detected).toHaveProperty('edgePath');
    expect(detected).toHaveProperty('chromePath');
  });

  it('rejects unsafe navigation and reports closed state cleanly', async () => {
    const engine = new BrowserEngine('/tmp/dafeiyu-test-profile');
    expect(engine.isRunning()).toBe(false);
    await expect(engine.navigate('https://www.douyin.com')).rejects.toThrow('浏览器尚未启动或已关闭');
    await expect(engine.screenshotPngBase64()).rejects.toThrow('浏览器尚未启动或已关闭');
  });
});
