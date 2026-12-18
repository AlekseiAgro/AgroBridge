import { ChildProcess, execFileSync, spawn } from 'child_process';
import { existsSync, mkdtempSync, readFileSync } from 'fs';
import { createServer } from 'http';
import { tmpdir } from 'os';
import { join } from 'path';
import { AddressInfo } from 'net';

const WEB_SRC = join(__dirname, '../../../web/src');
const GLOBALS_CSS = join(WEB_SRC, 'app/globals.css');
const HEADER = join(WEB_SRC, 'components/SiteHeader.tsx');
const HOME = join(WEB_SRC, 'app/[locale]/page.tsx');

type Measure = {
  client: number;
  scroll: number;
  diff: number;
  documentOverflow: boolean;
  overflowX: { html: string; body: string; header: string };
  overflowers: Array<{ cls: string; extra: number }>;
  headerLogoDisplay: string;
  wordmarkDisplay: string;
  wordmarkExtra: number;
  heroLogoDisplay: string;
  headerBottom: number;
  contentTop: number;
  gap: number;
  headlineTop: number;
  buttonsExtra: number[];
  searchBottom: number;
  searchWidth: number;
  mediaWidth: number;
  mediaBottom: number;
  dividerTop: number;
  searchCenterOffset: number;
  exampleVisible: boolean;
  exampleOverflow: boolean;
  visibleLogos: number;
  artworkLeftOffset: number;
  artworkCenterOffset: number;
  artworkHeight: number;
  drawerHasWordmark: boolean;
};

function readGlobalsCss(): string {
  return readFileSync(GLOBALS_CSS, 'utf8')
    .replace(/@import\s+['"]tailwindcss['"]\s*;/, '')
    .replace(/@theme\s+inline\s*\{[\s\S]*?\n\}/, '');
}

function findChrome(): string | null {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/local/bin/google-chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter((value): value is string => Boolean(value));
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function fixture(css: string): string {
  const logoPath = join(WEB_SRC, '../public/brand/agrobridge-logo.png');
  const logo = readFileSync(logoPath).toString('base64');
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>${css}</style>
  </head>
  <body>
    <div class="home">
      <section class="home-hero">
        <div class="home-hero__shell">
          <header class="site-header">
            <button type="button" class="site-header__menu-button">
              <span class="site-header__menu-icon" aria-hidden="true"></span>
              <span class="sr-only">Menu</span>
            </button>
            <a class="auth-brand" href="/">
              <img class="brand-logo" alt="AgroBridge" src="data:image/png;base64,${logo}" />
              <span class="auth-brand__wordmark">AgroBridge</span>
            </a>
            <div class="site-header__end">
              <nav class="site-header__nav">
                <a href="/catalog">Каталог</a>
                <a href="/requests">Запросы на покупку</a>
                <a href="/how-it-works">Как это работает</a>
              </nav>
              <div class="language-switcher">
                <button type="button" class="language-switcher__button">RU</button>
              </div>
            </div>
          </header>
          <div class="home-hero__layout">
            <div class="home-hero__content">
              <p class="home__brand">
                <img class="brand-logo" alt="AgroBridge" src="data:image/png;base64,${logo}" />
              </p>
              <p class="home__platform">Глобальная B2B-платформа сельхозторговли</p>
              <h1 class="home__headline">Грузинские хозяйства. Покупатели по всему миру.</h1>
              <p class="home__subtitle">Находите грузинских производителей, изучайте сельхозпродукцию, публикуйте запросы на покупку и обменивайтесь предложениями с покупателями и поставщиками в Грузии и на международных рынках.</p>
              <form class="home-search" role="search" action="/ru/catalog" method="get">
                <label class="sr-only" for="home-q">Поиск сельхозпродукции</label>
                <div class="home-search__bar">
                  <svg class="home-search__icon" width="20" height="20" aria-hidden="true"></svg>
                  <div class="home-search__field">
                    <input id="home-q" class="home-search__input" type="search" name="q" placeholder="Фундук, мёд, вино, молочные продукты…" />
                    <span aria-hidden="true" class="home-search__example">Фундук, мёд, вино, молочные продукты…</span>
                  </div>
                  <button type="submit" class="button button--primary home-search__button">Искать</button>
                </div>
                <p class="home-search__hint">Ищите по продукту, сорту или производителю.</p>
              </form>
              <div class="home__actions">
                <a class="button button--ghost" href="/catalog">Смотреть продукцию</a>
                <a class="button button--ghost" href="/sellers">Продавайте на AgroBridge</a>
              </div>
            </div>
            <div class="home-hero__media" aria-hidden="true"></div>
          </div>
          <ul class="home-capabilities">
            <li class="home-capabilities__item">Модерируемые объявления</li>
            <li class="home-capabilities__item">Проверка производителей</li>
            <li class="home-capabilities__item">Запросы на покупку и предложения</li>
            <li class="home-capabilities__item">Планирование по сезону урожая</li>
            <li class="home-capabilities__item">Семь языков</li>
          </ul>
        </div>
      </section>
    </div>
  </body>
</html>`;
}

const MEASURE_JS = `(() => {
  const root = document.documentElement;
  const extra = (parent, child) => {
    if (!parent || !child) return 0;
    return Math.max(0, Math.round(child.getBoundingClientRect().right - parent.getBoundingClientRect().right - 1));
  };
  const header = document.querySelector('.site-header');
  const wordmark = document.querySelector('.auth-brand__wordmark');
  const headerLogo = document.querySelector('.site-header .auth-brand .brand-logo');
  const heroLogo = document.querySelector('.home__brand');
  const logo = (headerLogo.offsetWidth ? headerLogo : heroLogo.querySelector('img')).getBoundingClientRect();
  const row = header.getBoundingClientRect();
  // Visible PNG bounds at 50% alpha: x=377..1427, y=157..785 on a 1773×887 canvas.
  const artworkLeft = logo.left + logo.width * 377 / 1773;
  const artworkCenter = logo.top + logo.height * 471 / 887;
  const content = document.querySelector('.home-hero__content');
  const headline = document.querySelector('.home__headline');
  const bar = document.querySelector('.home-search__bar').getBoundingClientRect();
  const media = document.querySelector('.home-hero__media').getBoundingClientRect();
  const example = document.querySelector('.home-search__example');
  const overflowers = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.right > root.clientWidth + 1) {
      overflowers.push({
        cls: String(el.className || el.tagName).slice(0, 90),
        extra: Math.round(r.right - root.clientWidth),
      });
    }
  }
  return {
    client: root.clientWidth,
    scroll: root.scrollWidth,
    diff: root.scrollWidth - root.clientWidth,
    documentOverflow: root.scrollWidth > root.clientWidth + 1,
    overflowX: {
      html: getComputedStyle(root).overflowX,
      body: getComputedStyle(document.body).overflowX,
      header: header ? getComputedStyle(header).overflowX : '',
    },
    overflowers: overflowers.slice(0, 8),
    headerLogoDisplay: headerLogo ? getComputedStyle(headerLogo).display : '',
    wordmarkDisplay: wordmark ? getComputedStyle(wordmark).display : '',
    wordmarkExtra: extra(header, wordmark),
    heroLogoDisplay: heroLogo ? getComputedStyle(heroLogo).display : '',
    headerBottom: header ? Math.round(header.getBoundingClientRect().bottom) : 0,
    contentTop: content ? Math.round(content.getBoundingClientRect().top) : 0,
    gap: header && content
      ? Math.round(content.getBoundingClientRect().top - header.getBoundingClientRect().bottom)
      : 0,
    headlineTop: headline ? Math.round(headline.getBoundingClientRect().top) : 0,
    buttonsExtra: [...document.querySelectorAll('.home__actions .button, .home-search__button')].map((button) => extra(root, button)),
    searchBottom: Math.round(bar.bottom),
    searchWidth: Math.round(bar.width),
    searchCenterOffset: Math.abs(bar.left + bar.width / 2 - root.clientWidth / 2),
    mediaWidth: Math.round(media.width),
    mediaBottom: Math.round(media.bottom),
    dividerTop: Math.round(document.querySelector('.home-capabilities').getBoundingClientRect().top),
    exampleVisible: example.clientWidth > 0,
    exampleOverflow: example.scrollWidth > example.clientWidth + 1,
    artworkLeftOffset: Math.abs(artworkLeft - row.left),
    artworkCenterOffset: Math.abs(artworkCenter - (row.top + row.height / 2)),
    artworkHeight: logo.height * 628 / 887,
    visibleLogos: [...document.querySelectorAll('.brand-logo')].filter(
      (logo) => getComputedStyle(logo).display !== 'none' && logo.getBoundingClientRect().width > 0,
    ).length,
    drawerHasWordmark: Boolean(document.querySelector('.site-header__drawer .auth-brand__wordmark')),
  };
})()`;

async function startStaticServer(
  files: Record<string, string>,
): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer((req, res) => {
    const name = (req.url ?? '/').replace(/^\//, '') || 'index.html';
    const body = files[name];
    if (!body) {
      res.statusCode = 404;
      res.end('not found');
      return;
    }
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

async function launchChrome(
  chrome: string,
): Promise<{ wsUrl: string; process: ChildProcess; cleanup: () => void }> {
  const dir = mkdtempSync(join(tmpdir(), 'ab-hero-refine-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(
    chrome,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--force-device-scale-factor=1',
      '--window-size=1280,900',
      `--user-data-dir=${dir}`,
      `--remote-debugging-port=${port}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const deadline = Date.now() + 15000;
  let wsUrl: string | undefined;
  while (Date.now() < deadline && !wsUrl) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    try {
      const version = JSON.parse(
        execFileSync('curl', ['-sS', `http://127.0.0.1:${port}/json/version`], {
          encoding: 'utf8',
          timeout: 1000,
        }),
      ) as { webSocketDebuggerUrl?: string };
      wsUrl = version.webSocketDebuggerUrl;
    } catch {
      /* starting */
    }
  }
  if (!wsUrl) {
    child.kill('SIGKILL');
    throw new Error(`Chrome did not open a DevTools port on ${port}`);
  }
  return { wsUrl, process: child, cleanup: () => child.kill('SIGKILL') };
}

async function cdpEvaluate(
  browserWs: string,
  url: string,
  viewport: { width: number; height: number },
): Promise<Measure> {
  const httpBase = browserWs.replace(/^ws/, 'http').replace(/\/devtools\/browser\/.*$/, '');
  const tab = JSON.parse(
    execFileSync('curl', ['-sS', '-X', 'PUT', `${httpBase}/json/new?${encodeURIComponent('about:blank')}`], {
      encoding: 'utf8',
      timeout: 5000,
    }),
  ) as { webSocketDebuggerUrl: string };
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener('open', () => resolve());
    ws.addEventListener('error', () => reject(new Error('CDP websocket failed')));
  });
  let nextId = 0;
  const pending = new Map<number, { resolve: (value: unknown) => void; reject: (err: Error) => void }>();
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(String(event.data)) as {
      id?: number;
      result?: unknown;
      error?: { message: string };
    };
    if (!msg.id || !pending.has(msg.id)) return;
    const waiter = pending.get(msg.id)!;
    pending.delete(msg.id);
    if (msg.error) waiter.reject(new Error(msg.error.message));
    else waiter.resolve(msg.result);
  });
  const send = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<unknown>((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: 1,
    mobile: viewport.width <= 1024,
  });
  await send('Page.navigate', { url });
  await new Promise((resolve) => setTimeout(resolve, 400));
  const result = (await send('Runtime.evaluate', {
    expression: MEASURE_JS,
    returnByValue: true,
  })) as { result: { value: Measure } };
  ws.close();
  return result.result.value;
}

describe('homepage hero mobile refine', () => {
  const css = readGlobalsCss();
  const header = readFileSync(HEADER, 'utf8');
  const home = readFileSync(HOME, 'utf8');
  const chrome = findChrome();
  const viewports = [
    { width: 320, height: 720 },
    { width: 375, height: 812 },
    { width: 390, height: 844 },
    { width: 430, height: 932 },
    { width: 640, height: 800 },
    { width: 641, height: 800 },
    { width: 768, height: 1024 },
    { width: 820, height: 1180 },
    { width: 1024, height: 768 },
    { width: 1280, height: 900 },
    { width: 1440, height: 900 },
  ];

  it('keeps one official logo per viewport and puts catalog search in the hero', () => {
    expect(header).toContain('<BrandLogo />');
    expect(header).toContain('auth-brand__wordmark');
    expect(header).toContain('AgroBridge');
    expect(home).toContain('home__brand');
    expect(home).toContain('<BrandLogo />');
    expect(home).toContain("{t('headline')}");
    expect(home).toContain('<HomeSearch />');
    expect(home).toContain("{t('ctaPrimary')}");
    expect(home).toContain("{t('ctaSell')}");
    expect(css).toContain('.auth-brand__wordmark');
    expect(css).not.toContain('hero-drift');
    expect(css).not.toMatch(/\.site-header[^{]*\{[^}]*overflow-x:\s*hidden/);
    expect(css).not.toMatch(/html[^{]*\{[^}]*overflow-x:\s*hidden/);
  });

  (chrome ? it : it.skip)(
    'keeps the hero search on the first screen without horizontal overflow',
    async () => {
      if (!chrome) return;
      const launched = await launchChrome(chrome);
      const server = await startStaticServer({ 'home.html': fixture(css) });
      try {
        for (const viewport of viewports) {
          const result = await cdpEvaluate(launched.wsUrl, `${server.url}/home.html`, viewport);
          const mobile = viewport.width <= 640;

          expect(result.documentOverflow).toBe(false);
          expect(result.diff).toBeLessThanOrEqual(1);
          expect(result.overflowers).toEqual([]);
          expect(result.overflowX.html).not.toBe('hidden');
          expect(result.overflowX.body).not.toBe('hidden');
          expect(result.overflowX.header).not.toBe('hidden');
          expect(result.drawerHasWordmark).toBe(false);
          expect(result.buttonsExtra.every((value) => value === 0)).toBe(true);
          expect(result.wordmarkExtra).toBe(0);

          expect(result.searchBottom).toBeLessThanOrEqual(viewport.height);
          expect(result.searchWidth).toBeGreaterThanOrEqual(Math.min(viewport.width - 48, 720));
          expect(result.searchCenterOffset).toBeLessThanOrEqual(1);
          expect(result.exampleVisible).toBe(mobile);
          expect(result.exampleOverflow).toBe(false);
          expect(result.visibleLogos).toBe(1);
          expect(result.artworkLeftOffset).toBeLessThan(1);
          expect(Math.round(result.artworkHeight)).toBe(51);

          if (mobile) {
            expect(result.headerLogoDisplay).toBe('none');
            expect(result.heroLogoDisplay).not.toBe('none');
            expect(result.wordmarkDisplay).not.toBe('none');
            expect(result.mediaWidth).toBe(0);
            expect(result.gap).toBeGreaterThanOrEqual(12);
            expect(result.gap).toBeLessThanOrEqual(40);
            expect(result.headlineTop).toBeGreaterThan(result.contentTop);
            expect(result.contentTop).toBeLessThan(viewport.height * 0.28);
          } else {
            expect(result.artworkCenterOffset).toBeLessThan(1);
            expect(result.headerLogoDisplay).not.toBe('none');
            expect(result.heroLogoDisplay).toBe('none');
            expect(result.wordmarkDisplay).toBe('none');
            expect(result.mediaWidth).toBe(result.client);
            expect(result.mediaBottom).toBe(result.dividerTop);
          }
        }
      } finally {
        launched.cleanup();
        await server.close();
      }
    },
    120000,
  );
});
