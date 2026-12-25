import fs from 'node:fs';
import type { BrowserContext, Page } from 'playwright-core';
import type {
  AppLogger,
  BrowserState,
  CaptchaCheckResult,
  DouyinVideoMeta,
  PageElementSummary,
  VideoPlaybackStatus,
} from '@dafeiyu/shared';
import { detectInstalledBrowsers } from './detect';

export interface DouyinSelectorConfig {
  author: string[];
  title: string[];
  captcha: string[];
  loginModal: string[];
}

export const DEFAULT_DOUYIN_SELECTORS: DouyinSelectorConfig = {
  author: [
    '[data-e2e="video-author-name"]',
    '[data-e2e="feed-video-nickname"]',
    'a[href*="/user/"] span',
  ],
  title: ['[data-e2e="video-desc"]', '[data-e2e="feed-video-desc"]', 'h1'],
  captcha: ['iframe[src*="captcha"]', '.secsdk-captcha-drag-wrapper', '#captcha_container'],
  loginModal: ['[id*="login-full-panel"]', '.login-mask-enter-done'],
};

export interface BrowserLaunchOptions {
  preferredBrowser?: 'edge' | 'chrome';
  userDataDir: string;
  headless?: boolean;
  initialUrl?: string;
}

export type BrowserActionInput =
  | { type: 'click'; x: number; y: number }
  | { type: 'key'; key: string }
  | { type: 'scroll'; deltaY: number }
  | { type: 'type'; text: string };

export class BrowserEngine {
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private state: BrowserState;

  constructor(
    defaultUserDataDir: string,
    private readonly logger?: AppLogger,
  ) {
    this.state = {
      running: false,
      browserType: null,
      executablePath: null,
      currentUrl: '',
      pageTitle: '',
      lastError: null,
      userDataDir: defaultUserDataDir,
      crashed: false,
    };
  }

  public getState(): BrowserState {
    return { ...this.state };
  }

  public isRunning(): boolean {
    return this.state.running && this.page !== null && !this.page.isClosed();
  }

  public async launch(options: BrowserLaunchOptions): Promise<BrowserState> {
    if (this.isRunning()) {
      return this.getState();
    }

    const detected = detectInstalledBrowsers();
    const preferEdge = (options.preferredBrowser ?? 'edge') === 'edge';
    const browserType: 'edge' | 'chrome' | null = preferEdge
      ? detected.edgePath
        ? 'edge'
        : detected.chromePath
          ? 'chrome'
          : null
      : detected.chromePath
        ? 'chrome'
        : detected.edgePath
          ? 'edge'
          : null;

    const executablePath =
      browserType === 'edge'
        ? detected.edgePath
        : browserType === 'chrome'
          ? detected.chromePath
          : null;

    if (!browserType || !executablePath) {
      const msg = '未检测到本机安装的 Microsoft Edge 或 Google Chrome，请先安装浏览器（本软件不下载大型内核）。';
      this.state.lastError = msg;
      this.logger?.error('browser-engine', msg);
      throw new Error(msg);
    }

    fs.mkdirSync(options.userDataDir, { recursive: true });
    this.state.userDataDir = options.userDataDir;
    this.state.crashed = false;
    this.state.lastError = null;

    try {
      const { chromium } = await import('playwright-core');
      this.context = await chromium.launchPersistentContext(options.userDataDir, {
        executablePath,
        headless: options.headless ?? false,
        viewport: { width: 1280, height: 800 },
        args: ['--disable-blink-features=AutomationControlled'],
      });

      this.page = this.context.pages()[0] ?? (await this.context.newPage());
      this.bindLifecycleListeners(this.page, this.context);

      this.state.running = true;
      this.state.browserType = browserType;
      this.state.executablePath = executablePath;

      if (options.initialUrl) {
        await this.navigate(options.initialUrl);
      } else {
        this.state.currentUrl = this.page.url();
        this.state.pageTitle = await this.page.title().catch(() => '');
      }

      this.logger?.info('browser-engine', `已启动本机 ${browserType === 'edge' ? 'Microsoft Edge' : 'Chrome'}`);
      return this.getState();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.state.running = false;
      this.state.lastError = msg;
      this.logger?.error('browser-engine', `浏览器启动失败: ${msg}`);
      throw new Error(`浏览器启动失败: ${msg}`);
    }
  }

  private bindLifecycleListeners(page: Page, context: BrowserContext): void {
    page.on('crash', () => {
      this.state.crashed = true;
      this.state.running = false;
      this.state.lastError = '浏览器页面异常崩溃';
      this.logger?.error('browser-engine', '检测到浏览器页面崩溃');
    });

    page.on('close', () => {
      this.state.running = false;
      this.page = null;
    });

    context.on('close', () => {
      this.state.running = false;
      this.context = null;
      this.page = null;
    });
  }

  private requirePage(): Page {
    if (!this.page || this.page.isClosed()) {
      throw new Error('浏览器尚未启动或已关闭');
    }
    return this.page;
  }

  public async close(): Promise<BrowserState> {
    try {
      if (this.context) {
        await this.context.close();
      }
    } finally {
      this.context = null;
      this.page = null;
      this.state.running = false;
      this.logger?.info('browser-engine', '浏览器已关闭');
    }
    return this.getState();
  }

  public async navigate(url: string): Promise<BrowserState> {
    const page = this.requirePage();
    if (!/^https?:\/\//i.test(url)) {
      throw new Error('仅允许导航到 http:// 或 https:// 页面');
    }
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    this.state.currentUrl = page.url();
    this.state.pageTitle = await page.title().catch(() => '');
    this.logger?.info('browser-engine', `页面已导航至: ${this.state.currentUrl}`);
    return this.getState();
  }

  public async screenshotPngBase64(): Promise<string> {
    const page = this.requirePage();
    const buf = await page.screenshot({ type: 'png', fullPage: false });
    return buf.toString('base64');
  }

  public async readPageSummary(): Promise<PageElementSummary> {
    const page = this.requirePage();
    const raw = await page.evaluate(() => {
      const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
        .slice(0, 12)
        .map((el) => (el.textContent ?? '').trim())
        .filter(Boolean);
      const buttons = Array.from(document.querySelectorAll('button, [role="button"]'))
        .slice(0, 20)
        .map((el) => (el.textContent ?? el.getAttribute('aria-label') ?? '').trim())
        .filter(Boolean);
      const inputs = Array.from(document.querySelectorAll('input, textarea'))
        .slice(0, 10)
        .map((el) => (el.getAttribute('placeholder') ?? el.getAttribute('name') ?? el.tagName).trim())
        .filter(Boolean);
      const videoCount = document.querySelectorAll('video').length;
      const bodyTextPreview = (document.body?.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
      return {
        url: location.href,
        title: document.title,
        headings,
        buttons,
        inputs,
        videoCount,
        bodyTextPreview,
      };
    });
    this.state.currentUrl = raw.url;
    this.state.pageTitle = raw.title;
    return raw;
  }

  public async checkVideoPlayback(): Promise<VideoPlaybackStatus> {
    const page = this.requirePage();
    return page.evaluate(() => {
      const video = document.querySelector('video');
      if (!video) {
        return {
          found: false,
          paused: true,
          ended: false,
          currentTime: 0,
          duration: 0,
          muted: false,
          srcPresent: false,
        };
      }
      return {
        found: true,
        paused: video.paused,
        ended: video.ended,
        currentTime: Number.isFinite(video.currentTime) ? Number(video.currentTime.toFixed(2)) : 0,
        duration: Number.isFinite(video.duration) ? Number(video.duration.toFixed(2)) : 0,
        muted: video.muted,
        srcPresent: Boolean(video.currentSrc || video.src),
      };
    });
  }

  public async switchVideo(direction: 'next' | 'prev'): Promise<void> {
    const page = this.requirePage();
    const key = direction === 'next' ? 'ArrowDown' : 'ArrowUp';
    await page.keyboard.press(key);
    this.logger?.info('browser-engine', `执行视频切换: ${direction === 'next' ? '下一个' : '上一个'}`);
  }

  public async performAction(action: BrowserActionInput): Promise<void> {
    const page = this.requirePage();
    switch (action.type) {
      case 'click':
        await page.mouse.click(action.x, action.y);
        break;
      case 'key':
        await page.keyboard.press(action.key);
        break;
      case 'scroll':
        await page.mouse.wheel(0, action.deltaY);
        break;
      case 'type':
        await page.keyboard.type(action.text);
        break;
    }
  }

  public async extractDouyinVideoMeta(selectors: DouyinSelectorConfig = DEFAULT_DOUYIN_SELECTORS): Promise<DouyinVideoMeta> {
    const page = this.requirePage();
    return page.evaluate((sel) => {
      const firstMatch = (list: string[]) => {
        for (const s of list) {
          const el = document.querySelector(s);
          if (el) return el;
        }
        return null;
      };
      const url = location.href;
      const vidMatch =
        url.match(/\/video\/(\d+)/) ||
        url.match(/[?&]modal_id=(\d+)/);
      const videoId = vidMatch ? vidMatch[1] : null;

      const authorEl = firstMatch(sel.author);
      const author = (authorEl?.textContent ?? '').replace(/^@/, '').trim().slice(0, 80);

      const descEl = firstMatch(sel.title);
      const title = (descEl?.textContent ?? document.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);

      const video = document.querySelector('video');
      const durationSec =
        video && Number.isFinite(video.duration) && video.duration > 0
          ? Math.round(video.duration)
          : null;

      const captionText = (document.body?.innerText ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 1200);

      return {
        videoUrl: url,
        videoId,
        author,
        title,
        durationSec,
        captionText,
      };
    }, selectors);
  }

  public async detectCaptchaOrLoginWall(): Promise<CaptchaCheckResult> {
    const page = this.requirePage();
    return page.evaluate(() => {
      const text = (document.body?.innerText ?? '').slice(0, 3000);
      const captchaFrame = document.querySelector(
        'iframe[src*="captcha"], .secsdk-captcha-drag-wrapper, #captcha_container',
      );
      if (captchaFrame) {
        return { blocked: true, reason: '检测到人机验证弹窗，请用户在 Edge 浏览器中手动完成验证后继续。' };
      }
      if (/请完成下列验证|拖动滑块|安全验证|验证码中间页/.test(text)) {
        return { blocked: true, reason: '页面提示需要安全验证，请手动处理后再恢复运行。' };
      }
      const loginModal = document.querySelector('[id*="login-full-panel"], .login-mask-enter-done');
      if (loginModal) {
        return { blocked: true, reason: '检测到登录提示弹窗，请用户在 Edge 中自行登录后继续。' };
      }
      return { blocked: false, reason: null };
    });
  }

  public async captureVideoFrameBase64(): Promise<string> {
    const page = this.requirePage();
    const videoEl = await page.$('video');
    if (videoEl) {
      const box = await videoEl.boundingBox();
      if (box && box.width >= 80 && box.height >= 80) {
        const buf = await videoEl.screenshot({ type: 'png' });
        return buf.toString('base64');
      }
    }
    return this.screenshotPngBase64();
  }
}
