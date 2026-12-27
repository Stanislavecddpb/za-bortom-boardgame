import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { setup, stepBot } from '../packages/engine/dist/index.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const shotsDir = resolve(root, 'shots');
mkdirSync(shotsDir, { recursive: true });

function findChrome() {
  if (process.env.CHROME && existsSync(process.env.CHROME)) return process.env.CHROME;
  const msPlaywright = join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  if (existsSync(msPlaywright)) {
    const dirs = readdirSync(msPlaywright).filter((d) => d.startsWith('chromium-')).sort().reverse();
    for (const d of dirs) {
      const candidate = join(msPlaywright, d, 'chrome-win64', 'chrome.exe');
      if (existsSync(candidate)) return candidate;
    }
  }
  const winChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  if (existsSync(winChrome)) return winChrome;
  const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  if (existsSync(edge)) return edge;
  throw new Error('Chrome/Chromium/Edge не найден. Укажите CHROME.');
}

const PORT = 3300 + (process.pid % 200);
const BASE = `http://127.0.0.1:${PORT}`;
const matchesDir = mkdtempSync(join(tmpdir(), 'zb-ui-'));

const server = spawn(process.execPath, ['packages/server/dist/index.js'], {
  cwd: root,
  env: { ...process.env, PORT: String(PORT), MATCHES_DIR: matchesDir },
  stdio: 'ignore',
});

const checks = [];
const check = (name, ok, details = '') => {
  checks.push({ name, ok: Boolean(ok), details });
  console.log(ok ? '  ✓' : '  ✗', name, details ? `(${details})` : '');
};

async function waitServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Сервер не запустился');
}

await waitServer();
const browser = await chromium.launch({ executablePath: findChrome() });

try {
  // 0. Home page screenshot & zero errors
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    page.on('response', (r) => { if (r.status() >= 400) errs.push(`${r.status()} ${r.url()}`); });
    await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.home-hero');
    await page.screenshot({ path: join(shotsDir, 'home.png') });
    check('Главная страница без ошибок и 404', errs.length === 0, errs.join(' | '));
    await ctx.close();
  }

  // 1. Check all required viewports: 1280x720, 1440x900, 1920x1080, 390x844
  for (const vp of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
    { width: 390, height: 844 },
  ]) {
    const ctx = await browser.newContext({ viewport: vp });
    const page = await ctx.newPage();
    const errors = [];
    const failedUrls = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('response', (r) => { if (r.status() >= 400) failedUrls.push(`${r.status()} ${r.url()}`); });

    await page.goto(`${BASE}/?nocurtain#/local?mode=hotseat&n=6`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.table-root');

    const metrics = await page.evaluate(async () => {
      await document.fonts.ready;
      const fonts = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family);
      return {
        scrollH: document.documentElement.scrollHeight,
        innerH: window.innerHeight,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        fonts: [...new Set(fonts)],
      };
    });

    check(
      `Нет прокрутки на ${vp.width}×${vp.height}`,
      metrics.scrollH <= metrics.innerH && metrics.scrollW <= metrics.innerW,
      `${metrics.scrollW}×${metrics.scrollH} <= ${metrics.innerW}×${metrics.innerH}`,
    );
    check(
      `Консоль и сеть без ошибок (${vp.width}×${vp.height})`,
      errors.length === 0 && failedUrls.length === 0,
      [...errors, ...failedUrls].join(' | '),
    );

    if (vp.width === 1440) {
      check(
        'Фирменные шрифты с кириллицей загружены',
        metrics.fonts.some((f) => f.includes('Alegreya')),
        metrics.fonts.join(', '),
      );
      await page.screenshot({ path: join(shotsDir, 'start.png') });
    }
    if (vp.width === 390) {
      // Minimize morning modal to see boat on mobile too
      const minBtn = await page.$('.modal-minimize');
      if (minBtn) await minBtn.click();
      await new Promise((r) => setTimeout(r, 150));
      await page.screenshot({ path: join(shotsDir, 'mobile.png') });
    }
    await ctx.close();
  }

  // 2. Interactive Tabletop: Zoom, Pan, Target Highlighting, Rules, Memo, Midgame, Cinematic & GameOver
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    // Build a rich midgame state on Day 3 right at a player's Day turn!
    let mid = setup(6, 'ui-midgame-rich', {
      names: ['Анна', 'Борис', 'Вера', 'Глеб', 'Дарья', 'Егор'],
    });
    let steps = 0;
    while (
      mid.phase !== 'gameover' &&
      !(mid.day >= 3 && mid.phase === 'day' && !mid.dayPending) &&
      steps < 400
    ) {
      mid = stepBot(mid);
      steps += 1;
    }

    await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle' });
    await page.evaluate((st) => {
      localStorage.setItem(
        'zb:localMatch:v1',
        JSON.stringify({ mode: 'hotseat', numPlayers: 6, state: st, prevState: null }),
      );
    }, mid);
    await page.goto(`${BASE}/?nocurtain#/local?mode=hotseat&n=6`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.table-root');
    await new Promise((r) => setTimeout(r, 300));

    // Reveal secret friend & enemy cards for crisp midgame screenshot!
    const peekBtn = await page.$('.dock-secrets .link-btn');
    if (peekBtn) await peekBtn.click();
    await new Promise((r) => setTimeout(r, 150));
    await page.screenshot({ path: join(shotsDir, 'midgame.png') });

    // Hover over a hand card -> verify floating portal preview (.card-preview-portal) appears unclipped!
    const handImg = await page.$('.hand-card-btn img');
    if (handImg) {
      await handImg.hover();
      await new Promise((r) => setTimeout(r, 150));
      const portalOk = await page.evaluate(() => {
        const el = document.querySelector('.card-preview-portal');
        if (!el) return false;
        const r = el.getBoundingClientRect();
        return r.width > 180 && r.height > 260 && r.top >= 0 && r.left >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight;
      });
      check('Наведение на карту увеличивает её поверх стола (как в Анк-Морпорке)', portalOk);
      await page.screenshot({ path: join(shotsDir, 'hover.png') });
      await page.mouse.move(10, 10);
    }

    // Wheel zoom + double-click fit-all
    const pctBefore = await page.$eval('.zoom-pct', (el) => el.textContent);
    const box = await page.$eval('.board-wrap', (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await page.mouse.move(box.x, box.y);
    await page.mouse.wheel(0, -240);
    await new Promise((r) => setTimeout(r, 120));
    const pctZoomed = await page.$eval('.zoom-pct', (el) => el.textContent);
    check('Зум колесом изменяет масштаб', pctZoomed !== pctBefore, `${pctBefore} -> ${pctZoomed}`);

    await page.mouse.dblclick(box.x, box.y);
    await new Promise((r) => setTimeout(r, 120));
    const pctAfterDbl = await page.$eval('.zoom-pct', (el) => el.textContent);
    check('Двойной щелчок возвращает «Всё поле»', pctAfterDbl === pctBefore, `${pctZoomed} -> ${pctAfterDbl}`);

    // Target highlighting & second-click deselect
    const swapBtn = await page.$('button:has-text("Поменяться")');
    if (swapBtn && !(await swapBtn.isDisabled())) {
      await swapBtn.click();
      const targets = (await page.$$('.bench-slot.is-target')).length;
      check('Подсветка допустимых целей на шлюпке', targets > 0, `банок: ${targets}`);
      await swapBtn.click();
      const targetsAfter = (await page.$$('.bench-slot.is-target')).length;
      check('Повторный клик снимает выбор цели', targetsAfter === 0, `осталось: ${targetsAfter}`);
    }

    // Rules modal & Memo modal
    await page.getByRole('button', { name: /Правила/ }).click();
    check('Окно «Правила» открывается', await page.isVisible('text=Правила — коротко'));
    await page.getByRole('button', { name: 'Закрыть' }).click();

    await page.getByRole('button', { name: /Памятка/ }).click();
    check('Окно «Памятка» открывается со сканами', await page.isVisible('.memo-body img'));
    await page.getByRole('button', { name: /Закрыть/ }).click();

    // Trigger live epic Cinematic Event (step bot until nav_reveal / fight_result / overboard fires!)
    let triggered = false;
    for (let k = 0; k < 45; k++) {
      await page.evaluate(() => window.__zb.stepBot());
      await new Promise((r) => setTimeout(r, 90));
      if (await page.isVisible('.cine-show')) {
        triggered = true;
        await new Promise((r) => setTimeout(r, 900)); // let stage 1 animations settle for screenshot!
        await page.screenshot({ path: join(shotsDir, 'cinematic.png') });
        break;
      }
    }
    check('Эпичная анимация события (CinematicShow) срабатывает', triggered);

    // GameOver screenshot using a real completed bot match
    let fin = setup(6, 'ui-gameover-seed', {
      names: ['Анна', 'Борис', 'Вера', 'Глеб', 'Дарья', 'Егор'],
    });
    let fSteps = 0;
    while (fin.phase !== 'gameover' && fSteps < 2000) {
      fin = stepBot(fin);
      fSteps += 1;
    }
    await page.evaluate((st) => {
      localStorage.setItem(
        'zb:localMatch:v1',
        JSON.stringify({ mode: 'hotseat', numPlayers: 6, state: st, prevState: null }),
      );
    }, fin);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.gameover-modal');
    await new Promise((r) => setTimeout(r, 250));
    await page.screenshot({ path: join(shotsDir, 'gameover.png') });
    check('Окно итогов партии с разбором очков отображается', true);

    await ctx.close();
  }

  // 3. Online 4-player room: Lobby, Embed mode (?name=&embed=1), Start & Spectator hidden-info check
  {
    const createRes = await fetch(`${BASE}/games/za-bortom/create`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ numPlayers: 4 }),
    });
    const { matchID } = await createRes.json();

    // Test embed=1 + ?name= prefill
    const ctx1 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p1 = await ctx1.newPage();
    await p1.goto(`${BASE}/?name=КапитанАня&embed=1#/m/${matchID}`, { waitUntil: 'networkidle' });
    await p1.waitForSelector('.lobby-card');
    const prefilled = await p1.inputValue('.lobby-card input');
    const shareHidden = !(await p1.isVisible('.share-links'));
    check('embed=1 прячет навигацию и подставляет ?name=', prefilled === 'КапитанАня' && shareHidden, prefilled);

    // Reload non-embed to capture full lobby screenshot
    await p1.goto(`${BASE}/#/m/${matchID}`, { waitUntil: 'networkidle' });
    await p1.fill('.lobby-card input', 'Аня');
    await p1.getByRole('button', { name: 'Занять место' }).first().click();
    await p1.waitForSelector('.char-picker-section');
    await p1.getByRole('button', { name: 'Миледи' }).click();
    await new Promise((r) => setTimeout(r, 200));
    await p1.screenshot({ path: join(shotsDir, 'lobby.png') });
    check('Лобби комнаты работает и позволяет выбрать персонажа', true);

    // Seat 3 more players via API so host can start
    for (const [i, nm] of [[1, 'Борис'], [2, 'Вера'], [3, 'Глеб']]) {
      await fetch(`${BASE}/api/${matchID}/seat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ seat: i, name: nm }),
      });
    }
    await p1.waitForSelector('button:has-text("Начать партию!"):not([disabled])');
    await p1.getByRole('button', { name: /Начать партию/ }).click();
    await p1.waitForSelector('.table-root');

    // Spectator view
    const ctxWatch = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pw = await ctxWatch.newPage();
    await pw.goto(`${BASE}/#/m/${matchID}/watch`, { waitUntil: 'networkidle' });
    await pw.waitForSelector('.table-root');
    const hasSpectatorBar = await pw.isVisible('.spectator-bar');
    const hasNoSecretDock = (await pw.$$('.dock-secrets')).length === 0;
    check('Режим зрителя не показывает тайных карт и рук', hasSpectatorBar && hasNoSecretDock);
    await pw.screenshot({ path: join(shotsDir, 'watch.png') });

    await ctx1.close();
    await ctxWatch.close();
  }
} finally {
  await browser.close();
  server.kill();
  rmSync(matchesDir, { recursive: true, force: true });
}

const failed = checks.filter((c) => !c.ok);
if (failed.length) {
  console.error(`\nПровалено проверок: ${failed.length}`);
  process.exit(1);
}
console.log(`\nВсе ${checks.length} UI-проверок пройдены! Скриншоты в shots/`);
