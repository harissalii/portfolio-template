// Browser tests. Build first (npm run build), then: npm run test:site
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtemp, cp, readFile, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { serve } from '../scripts/serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.join(import.meta.dirname, '..');
let browser, server, base, tmp;

before(async () => {
  // A copy of the content with 12 projects (one with a missing image) to exercise "Load more".
  tmp = await mkdtemp(path.join(os.tmpdir(), 'portfolio-'));
  await cp(path.join(root, 'content'), path.join(tmp, 'content'), { recursive: true });
  // Fixed test projects, so editing your own content never breaks the tests.
  const sharp = createRequire(import.meta.url)('sharp');
  await sharp({ create: { width: 1600, height: 1000, channels: 3, background: '#18263f' } }).png().toFile(path.join(tmp, 'content/uploads/test.png'));
  const titles = [['Sample: Shop dashboard', ['React']], ['Sample: Booking app', ['Next.js']], ['Sample: Docs search', ['TypeScript']], ['Sample: Status page', ['Python']]];
  const projects = titles.map(([title, tags]) => ({ title, tags, summary: 'Test project.', image: '/uploads/test.png' }));
  for (let i = 5; i <= 12; i++) projects.push({ title: `Extra project ${i}`, summary: 'Filler for the paging test.', tags: ['Go'], image: i === 5 ? '/uploads/missing.png' : '' });
  await writeFile(path.join(tmp, 'content/projects.json'), JSON.stringify(projects));
  const siteFile = path.join(tmp, 'content/site.json');
  await writeFile(siteFile, JSON.stringify({ ...JSON.parse(await readFile(siteFile, 'utf8')), featured: titles[0][0], turnstileSiteKey: '' }));
  execFileSync('node', [path.join(root, 'scripts/build.mjs')], { env: { ...process.env, CONTENT_DIR: path.join(tmp, 'content'), OUT_DIR: path.join(tmp, 'dist') }, stdio: 'ignore' });
  server = await serve(path.join(tmp, 'dist'));
  base = `http://localhost:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); server?.close(); await rm(tmp, { recursive: true, force: true }); });

async function open(url = '/', width = 1280) {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  page.problems = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) page.problems.push(m.text()); });
  page.on('pageerror', (e) => page.problems.push(e.message));
  await page.goto(base + url);
  return page;
}
const fill = async (page) => {
  await page.getByLabel('Name', { exact: true }).fill('Ada');
  await page.getByLabel('Email').fill('ada@example.com');
  await page.getByLabel('Message').fill('Hello, I would like to talk about a role.');
  await page.getByRole('button', { name: 'Send message' }).click();
};

test('contact form shows success at once, and submits', async () => {
  const page = await open();
  let body;
  await page.route('**/api/contact', async (route) => { body = route.request().postDataJSON(); await new Promise((r) => setTimeout(r, 800)); await route.fulfill({ json: { ok: true } }); });
  await fill(page);
  assert.ok(await page.locator('.sent').isVisible(), 'success shown before the server answers');
  await page.waitForResponse('**/api/contact');
  assert.equal(body.email, 'ada@example.com');
  assert.ok(await page.locator('.toast').isHidden());
  await page.close();
});
test('contact form reverts with a retry button when sending fails', async () => {
  const page = await open();
  await fill(page); // real handler, no keys configured
  await page.locator('.toast').waitFor();
  assert.match(await page.locator('.toast p').textContent(), /not set up/);
  assert.equal(await page.getByLabel('Name', { exact: true }).inputValue(), 'Ada', 'typed text is kept');
  assert.ok(await page.getByRole('button', { name: 'Try again' }).isVisible());
  await page.close();
});
test('invalid input is caught before sending', async () => {
  const page = await open();
  await page.getByRole('button', { name: 'Send message' }).click();
  assert.equal(await page.locator('.form-error').textContent(), 'Enter your name.');
  await page.close();
});

test('every internal link leads somewhere real', async () => {
  const seen = new Set(['/']);
  const queue = ['/'];
  const page = await open();
  while (queue.length) {
    const url = queue.shift();
    await page.goto(base + url);
    for (const href of await page.$$eval('a[href]', (as) => as.map((a) => a.href))) {
      const u = new URL(href);
      if (u.origin !== base) continue;
      const res = await page.request.get(u.origin + u.pathname);
      assert.equal(res.status(), 200, `${href} on ${url}`);
      if (u.hash && u.pathname === new URL(page.url()).pathname) assert.equal(await page.locator(u.hash).count(), 1, `missing ${u.hash}`);
      if (u.pathname.endsWith('/') && !seen.has(u.pathname)) { seen.add(u.pathname); queue.push(u.pathname); }
    }
  }
  assert.equal(seen.size, 13);
  await page.close();
});

test('load more, filter, debounced search and empty state', async () => {
  const page = await open();
  const shown = page.locator('.card:visible');
  assert.equal(await shown.count(), 9);
  await page.getByRole('button', { name: 'Load more' }).click();
  assert.equal(await shown.count(), 12);
  await page.getByRole('button', { name: 'Python' }).click();
  assert.equal(await shown.count(), 1);
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await page.getByLabel('Search projects').fill('booking');
  await page.waitForTimeout(100);
  assert.equal(await shown.count(), 9, 'nothing changes before 300ms');
  await page.waitForTimeout(350);
  assert.equal(await shown.count(), 1);
  await page.getByLabel('Search projects').fill('zzzz');
  await page.waitForTimeout(450);
  assert.ok(await page.getByText('No projects match that search.').isVisible());
  await page.getByRole('button', { name: 'Show all projects' }).click();
  assert.equal(await shown.count(), 9);
  await page.close();
});

test('mobile menu opens and closes', async () => {
  const page = await open('/', 360);
  const nav = page.locator('#menu');
  assert.ok(await nav.isHidden());
  await page.getByRole('button', { name: 'Menu' }).click();
  assert.ok(await nav.isVisible());
  await page.keyboard.press('Escape');
  assert.ok(await nav.isHidden());
  await page.getByRole('button', { name: 'Menu' }).click();
  await nav.getByRole('link', { name: 'Work' }).click();
  assert.ok(await nav.isHidden());
  await page.close();
});

test('no sideways scroll, four type sizes at most, 44px tap targets, no errors', async () => {
  for (const width of [360, 768, 1280]) {
    for (const url of ['/', '/projects/sample-shop-dashboard/', '/nope']) {
      const page = await open(url, width);
      if (width === 360) await page.getByRole('button', { name: 'Menu' }).click();
      const report = await page.evaluate(() => {
        const sizes = new Set();
        for (const el of document.querySelectorAll('body *')) {
          const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || /INPUT|TEXTAREA/.test(el.tagName);
          if (hasText && el.getClientRects().length && !el.closest('noscript')) sizes.add(getComputedStyle(el).fontSize);
        }
        const small = [...document.querySelectorAll('button, input, textarea, nav a, .btn, .brand, footer a, h2 a, h3 a')]
          .filter((el) => el.getClientRects().length && !el.closest('.trap, .skip'))
          .filter((el) => { const r = el.getBoundingClientRect(); return r.height < 44 || r.width < 44; })
          .map((el) => `${el.tagName} ${el.textContent.trim()}`);
        return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, sizes: [...sizes], small };
      });
      assert.equal(report.overflow, 0, `${url} at ${width}`);
      assert.ok(report.sizes.length <= 4, `${url} at ${width}: ${report.sizes}`);
      if (width === 360) assert.deepEqual(report.small, [], url);
      assert.deepEqual(page.problems, [], url);
      await page.close();
    }
  }
});

test('broken image shows a message, and the 404 page offers a way home', async () => {
  const page = await open();
  assert.equal(await page.getByText('No image yet').count() > 0, true);
  await page.route('**/img/**', (r) => r.abort());
  await page.reload();
  await page.getByText('Image unavailable').first().waitFor();
  const res = await page.goto(`${base}/nope`);
  assert.equal(res.status(), 404);
  await page.getByRole('link', { name: 'Back to home' }).click();
  assert.equal(new URL(page.url()).pathname, '/');
  await page.close();
});

test('security headers are sent', async () => {
  const res = await fetch(base);
  for (const h of ['content-security-policy', 'x-frame-options', 'referrer-policy', 'x-content-type-options']) assert.ok(res.headers.get(h), h);
});

test('clock and calendar show the owner\'s time zone and today', async () => {
  const page = await open();
  const now = new Date();
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric' }).format(now);
  const hour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', hourCycle: 'h23' }).format(now);
  assert.match(await page.locator('.digital').textContent(), new RegExp(`^${hour}:\\d\\d:\\d\\d$`));
  assert.equal(await page.locator('.calendar [aria-current="date"]').textContent(), day);
  await page.close();
});

test('quotes can be stepped through and motion can be paused', async () => {
  const page = await open();
  const first = await page.locator('.quote blockquote').textContent();
  await page.getByRole('button', { name: 'Next line' }).click();
  assert.notEqual(await page.locator('.quote blockquote').textContent(), first);
  await page.getByRole('button', { name: 'Pause motion' }).click();
  assert.equal(await page.locator('html').getAttribute('data-motion'), 'off');
  const frame = () => page.locator('canvas.web').evaluate((c) => c.toDataURL());
  const a = await frame();
  await page.waitForTimeout(400);
  assert.equal(await frame(), a, 'web stands still when paused');
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('data-motion'), 'off', 'choice is remembered');
  await page.close();
});

test('front introduces the owner, and threads can be chosen', async () => {
  const page = await open();
  assert.match(await page.locator('h1').getAttribute('aria-label'), /I am\s+Rayne/);
  assert.equal(await page.locator('.hero .card, .feature').count(), 0, 'no project card on the front');
  assert.equal(await page.locator('.socials a[href^="mailto:"]').count(), 1);
  assert.equal(await page.locator('.panel:visible').count(), 1);
  await page.getByRole('button', { name: 'Automation' }).click();
  assert.equal(await page.locator('.panel:visible h3').textContent(), 'Automation');
  for (const file of ['portrait.jpg', 'about.jpg']) assert.equal((await page.request.get(`${base}/art/${file}`)).status(), 200, file);
  await page.close();
});

test('spiders and letters move, and Pause motion stops them', async () => {
  const page = await open();
  const where = () => page.locator('.crawler.c1').boundingBox();
  const state = () => page.locator('.hero h1 .ch').first().evaluate((el) => getComputedStyle(el).animationPlayState);
  const before = await where();
  await page.waitForTimeout(600);
  assert.notEqual((await where()).x, before.x);
  assert.equal(await state(), 'running');
  await page.getByRole('button', { name: 'Pause motion' }).click();
  assert.equal(await state(), 'paused');
  await page.close();
});

test('with reduced motion the page stays still until the visitor presses Play', async () => {
  const page = await open();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  const letter = page.locator('.hero h1 .ch').first();
  assert.equal(await letter.evaluate((el) => getComputedStyle(el).animationName), 'none');
  assert.equal(await page.locator('.crawler.c1').isVisible(), false);
  await page.getByRole('button', { name: 'Play motion' }).click();
  assert.equal(await letter.evaluate((el) => getComputedStyle(el).animationName), 'hop');
  assert.equal(await page.locator('.crawler.c1').isVisible(), true);
  await page.close();
});

test('the theme button cycles red, red-and-blue and pink, and is remembered', async () => {
  const page = await open();
  const theme = () => page.locator('html').getAttribute('data-theme');
  const hero = () => page.locator('.hero').evaluate((el) => getComputedStyle(el).backgroundImage);
  const red = await hero();
  await page.getByRole('button', { name: 'Blue theme' }).click();
  assert.equal(await theme(), 'spidey');
  const blue = await hero();
  assert.notEqual(blue, red);
  await page.getByRole('button', { name: 'Pink theme' }).click();
  await page.reload();
  assert.equal(await theme(), 'white');
  assert.notEqual(await hero(), blue);
  await page.getByRole('button', { name: 'Red theme' }).click();
  assert.equal(await hero(), red);
  await page.close();
});
