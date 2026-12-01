/**
 * Desktop Admin end-to-end test (mandatory workflow of the task, steps 1–18).
 * Drives the desktop renderer (the shared React build) through the REAL desktop networking modules (test/harness.cjs)
 * in Chromium, against the real Backend + PostgreSQL, and cross-checks every change in the Web Admin Panel.
 *
 *   env: DESKTOP_PORT (5199) · WEB (http://localhost:5173) · API (http://localhost:4000) · PG* for psql
 *        PW = path of the playwright package · ADMIN_EMAIL / ADMIN_PASSWORD
 */
const { spawn, execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PW || 'playwright');

const PORT = +process.env.DESKTOP_PORT || 5199;
const D = `http://localhost:${PORT}`;
const WEB = process.env.WEB || 'http://localhost:5173';
const API = process.env.API || 'http://localhost:4000';
const ADMIN = { email: process.env.ADMIN_EMAIL || 'admin@test.local', password: process.env.ADMIN_PASSWORD || 'AdminPass12345!' };
const STATE = fs.mkdtempSync('/tmp/aop-desktop-');
const SHOTS = process.env.SHOTS || '/home/claude/shots';
const STUB = path.join(__dirname, 'preload-stub.js');
const sql = (q) => execSync(`psql -Atc "${q.replace(/"/g, '\\"')}"`, { env: { PGHOST: 'localhost', PGUSER: 'aop', PGPASSWORD: 'aop_dev_password', PGDATABASE: 'aop', ...process.env } }).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const res = [];
const step = async (name, fn) => {
  try { await fn(); res.push([name, true]); console.log('PASS', name); }
  catch (e) { res.push([name, false]); console.log('FAIL', name, '\n    ', String(e.message || e).split('\n').slice(0, 3).join(' | ')); }
};

let harness = null;
async function startHarness() {
  harness = spawn(process.execPath, [path.join(__dirname, 'harness.cjs')], { env: { ...process.env, PORT: String(PORT), STATE_DIR: STATE }, stdio: ['ignore', 'pipe', 'inherit'] });
  for (let i = 0; i < 50; i++) { try { await fetch(`${D}/__desktop/info`); return; } catch { await sleep(100); } }
  throw new Error('harness did not start');
}
async function stopHarness() { if (harness) { harness.kill(); await new Promise((r) => harness.once('exit', r)); harness = null; } }
const ctl = (p) => fetch(`${D}${p}`).then((r) => r.json());

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  let ctx; let p;
  async function launchApp() {
    ctx = await browser.newContext({ viewport: { width: 1366, height: 820 } });
    await ctx.addInitScript({ path: STUB });
    p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`${D}/admin`, { waitUntil: 'networkidle' });
  }
  const web = await browser.newContext({ viewport: { width: 1366, height: 820 } });
  const w = await web.newPage();
  const webLogin = async () => {
    await w.goto(`${WEB}/hy/login`, { waitUntil: 'networkidle' });
    await w.locator('input[type="email"]').fill(ADMIN.email); await w.locator('input[type="password"]').fill(ADMIN.password);
    await w.locator('form button[type="submit"]').click(); await w.waitForTimeout(900);
  };
  sql('UPDATE site_settings SET christmas_mode = false, theme_version = theme_version + 1');
  execSync('psql -c "NOTIFY theme_changed"', { env: { PGHOST: 'localhost', PGUSER: 'aop', PGPASSWORD: 'aop_dev_password', PGDATABASE: 'aop', ...process.env } });
  const custEmail = `desk.cust.${Date.now()}@test.local`;
  await fetch(`${API}/api/v1/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: custEmail, password: 'CustomerPass123!', firstName: 'Desk', lastName: 'Customer' }) });

  await startHarness();

  /* 1 ------------------------------------------------------------------ */
  await step('01 launch: app opens on the desktop sign-in screen with a connection indicator', async () => {
    await launchApp();
    await p.getByTestId('desktop-login').waitFor();
    assert.equal(new URL(p.url()).pathname, '/desktop/login');
    assert.ok(await p.getByTestId('desktop-status').isVisible());
    await p.screenshot({ path: `${SHOTS}/desk-01-login.png` });
  });
  await step('01b server address: insecure remote http refused, local backend accepted, status goes online', async () => {
    await p.getByTestId('desktop-server').fill('http://architectofperfumery.example');
    await p.getByTestId('desktop-server-save').click();
    await p.getByText(/միայն https/).first().waitFor();
    await p.getByTestId('desktop-server').fill(API);
    await p.getByTestId('desktop-server-save').click();
    await p.waitForFunction(() => document.querySelector('[data-testid=desktop-status]')?.dataset.state === 'online', null, { timeout: 10000 });
  });

  /* 2 ------------------------------------------------------------------ */
  await step('02 login: non-admin and wrong password refused; administrator signs in with the same web credentials', async () => {
    await p.getByTestId('desktop-email').fill(custEmail); await p.getByTestId('desktop-password').fill('CustomerPass123!');
    await p.getByTestId('desktop-submit').click();
    await p.getByText(/ադմինիստրատորի իրավունքներ չունի/).waitFor();
    await p.getByTestId('desktop-email').fill(ADMIN.email); await p.getByTestId('desktop-password').fill('wrong-password-1');
    await p.getByTestId('desktop-submit').click();
    await p.locator('[role=alert]').first().waitFor();
    assert.equal(new URL(p.url()).pathname, '/desktop/login');
    const bodies = [];
    p.on('response', async (r) => { if (r.url().endsWith('/api/v1/auth/login')) bodies.push(await r.text().catch(() => '')); });
    await p.getByTestId('desktop-password').fill(ADMIN.password);
    await p.getByTestId('desktop-submit').click();
    await p.waitForURL((u) => u.pathname === '/admin', { timeout: 10000 });
    const st = await ctl('/__test/state');
    assert.ok(st.token && st.token.length > 20, 'token stored in main process');
    assert.ok(!st.file.includes(st.token), 'token file is not plain text');
    assert.ok(bodies.length && bodies.every((b) => !b.includes(st.token)), 'token leaked to the page');
    assert.equal(await p.evaluate(() => document.cookie), '', 'no cookies in the desktop renderer');
    assert.equal(sql(`SELECT client FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = '${ADMIN.email}') ORDER BY created_at DESC LIMIT 1`), 'desktop');
  });

  /* 3 ------------------------------------------------------------------ */
  await step('03 dashboard loads real statistics from the Backend', async () => {
    await p.waitForFunction(() => document.querySelectorAll('aside nav a').length > 5 && /\d/.test(document.body.innerText));
    const t = await p.locator('body').innerText();
    assert.match(t, /Dashboard/); assert.ok(t.length > 200);
    await p.screenshot({ path: `${SHOTS}/desk-03-dashboard.png` });
  });

  /* 4–6 ---------------------------------------------------------------- */
  let product;
  const LONGEVITY = 40 + Math.floor(Math.random() * 50);
  await step('04 products load from the Backend (menu shortcut Ctrl+3 → navigate)', async () => {
    await ctl('/__test/emit?channel=navigate&payload=/admin/products');
    await p.waitForURL((u) => u.pathname === '/admin/products');
    await p.locator('tbody tr').first().waitFor();
    assert.ok(await p.locator('tbody tr').count() > 0);
    product = (await p.locator('tbody tr').first().locator('td').nth(2).innerText()).trim(); // slug column
    assert.ok(product, 'product slug');
  });
  await step('05 edit a product in the desktop app → saved through the API to PostgreSQL', async () => {
    await p.locator('tbody tr', { hasText: product }).first().click();
    const f = p.getByLabel('Longevity %'); await f.waitFor();
    await f.fill(String(LONGEVITY));
    await p.getByRole('button', { name: 'Պահպանել' }).click();
    await p.waitForFunction(() => !document.querySelector('[role=dialog]'), null, { timeout: 10000 });
    assert.equal(+sql(`SELECT longevity_pct FROM products WHERE slug = '${product}'`), LONGEVITY);
    assert.ok(+sql(`SELECT count(*) FROM audit_log WHERE entity = 'products' AND created_at > now() - interval '1 minute'`) >= 1);
  });
  await step('06 the change appears in the Web Admin Panel', async () => {
    await webLogin();
    await w.goto(`${WEB}/admin/products`, { waitUntil: 'networkidle' });
    await w.locator('tbody tr', { hasText: product }).first().click();
    await w.getByLabel('Longevity %').waitFor();
    assert.equal(await w.getByLabel('Longevity %').inputValue(), String(LONGEVITY));
    // and back: a web edit is visible in the desktop app after F5 (data refresh)
    await w.getByLabel('Longevity %').fill(String(LONGEVITY + 1));
    await w.getByRole('button', { name: 'Պահպանել' }).click(); await w.waitForTimeout(800);
    await ctl('/__test/emit?channel=refresh&payload=1');
    await p.waitForTimeout(500);
    await p.locator('tbody tr', { hasText: product }).first().click();
    await p.waitForFunction((v) => document.querySelector('input')?.closest('form') && [...document.querySelectorAll('label')].some((l) => l.textContent.startsWith('Longevity %') && l.querySelector('input').value === v), String(LONGEVITY + 1), { timeout: 8000 });
    await p.keyboard.press('Escape'); await p.getByRole('button', { name: 'Չեղարկել' }).click().catch(() => {});
  });

  /* 7–8 ---------------------------------------------------------------- */
  let ref;
  await step('07 a new booking raises a Windows notification; the admin confirms it in the desktop app', async () => {
    const slot = sql("SELECT s.id FROM booking_slots s WHERE s.starts_at > now() + interval '2 days' AND NOT s.is_blocked AND s.booked < s.capacity ORDER BY s.starts_at LIMIT 1");
    const email = `desk.book.${Date.now()}@test.local`;
    // Published legal policies must be accepted with their current versions (bank VPOS compliance).
    const policies = (await (await fetch(`${API}/api/v1/public/bootstrap`)).json()).legal.policies;
    const legal = policies.length ? { legal: { accept: true, versions: Object.fromEntries(policies.map((p) => [p.key, p.version])) } } : {};
    const r = await fetch(`${API}/api/v1/booking/bookings`, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({ slotId: +slot, participants: 1, firstName: 'Դեսկ', lastName: 'Թեստ', phone: `+3749${String(Date.now()).slice(-7)}`, email, ...legal }) });
    assert.equal(r.status, 201, await r.text());
    ref = sql(`SELECT ref FROM bookings WHERE email = '${email}'`);
    await ctl('/__test/emit?channel=refresh&payload=1'); // F5 / window focus re-polls the booking counters
    let n;
    for (let i = 0; i < 30 && !n; i++) { n = (await ctl('/__test/notifications')).find((x) => x.title.includes(ref)); if (!n) await sleep(500); }
    assert.ok(n, 'no native notification for the new booking');
    await p.getByTestId('booking-toast').waitFor();
    assert.equal(n.route, '/admin/bookings');
    await ctl('/__test/emit?channel=navigate&payload=/admin/bookings');
    await p.locator('tr', { hasText: ref }).locator('td').nth(2).click();
    const d = p.getByTestId('booking-detail');
    await d.getByRole('button', { name: 'Հաստատել' }).click();
    await d.getByText('Հաստատված').first().waitFor();
    assert.equal(sql(`SELECT status FROM bookings WHERE ref = '${ref}'`), 'confirmed');
    await p.screenshot({ path: `${SHOTS}/desk-07-booking.png` });
  });
  await step('08 the booking and its new status appear in the Web Admin Panel', async () => {
    await w.goto(`${WEB}/admin/bookings`, { waitUntil: 'networkidle' });
    const row = w.locator('tr', { hasText: ref }); await row.waitFor();
    assert.match(await row.innerText(), /Հաստատված/);
  });

  /* 9–13 --------------------------------------------------------------- */
  const HEAD = `Desktop վերնագիր ${Date.now() % 10000}`;
  const HEAD_RU = `Заголовок desktop ${Date.now() % 10000}`;
  await step('09–11 Visual Website Editor inside the desktop app: click heading, change text, live preview', async () => {
    await ctl('/__test/emit?channel=navigate&payload=/admin/site-editor');
    await p.getByTestId('site-editor').waitFor();
    await p.waitForFunction(() => window.frames['aop-editor-preview']?.document.querySelectorAll('[data-cms-key]').length > 20, null, { timeout: 20000 });
    const fr = p.frame({ name: 'aop-editor-preview' });
    assert.equal(await fr.evaluate(() => typeof window.aopDesktop), 'undefined', 'preview iframe must not get the desktop bridge');
    await p.frameLocator('[data-testid=preview-frame]').locator('[data-cms-key="home.regular.hero.title"]').click();
    await p.getByTestId('text-hy').fill(HEAD);
    await p.waitForFunction((t) => window.frames['aop-editor-preview'].document.querySelector('h1')?.textContent === t, HEAD);
    await p.waitForFunction(() => document.querySelector('[data-testid=save-status]')?.dataset.state === 'saved', null, { timeout: 10000 });
    const pub = await (await fetch(`${API}/api/v1/public/site-content?locale=hy`)).text();
    assert.ok(!pub.includes(HEAD), 'draft leaked before publishing');
    // Russian: the same field group offers RU; the preview language switch offers RU (/ru)
    await p.getByTestId('text-ru').fill(HEAD_RU);
    await p.waitForFunction(() => document.querySelector('[data-testid=save-status]')?.dataset.state === 'saved', null, { timeout: 10000 });
    await p.getByTestId('locale-switch').locator('[data-value=ru]').click();
    await p.waitForFunction((t) => window.frames['aop-editor-preview']?.location.pathname === '/ru' && window.frames['aop-editor-preview'].document.querySelector('h1')?.textContent === t, HEAD_RU, { timeout: 10000 });
    await p.getByTestId('locale-switch').locator('[data-value=hy]').click();
    await p.screenshot({ path: `${SHOTS}/desk-10-editor.png` });
  });
  await step('12–13 publish from the desktop app → the public website shows the change', async () => {
    await p.getByTestId('publish').click(); await p.getByTestId('publish-note').fill('Desktop E2E');
    await p.getByTestId('publish-confirm').click(); await p.getByTestId('toast').waitFor();
    const v = await browser.newPage(); await v.goto(`${WEB}/hy`, { waitUntil: 'networkidle' }); await v.waitForTimeout(500);
    assert.equal(await v.locator('h1').first().innerText(), HEAD);
    await v.goto(`${WEB}/ru`, { waitUntil: 'networkidle' }); await v.waitForTimeout(500);
    assert.equal(await v.locator('h1').first().innerText(), HEAD_RU);
    await v.close();
    // restore the built-in heading (publish an empty document; history keeps everything)
    const d = JSON.parse(sql('SELECT row_to_json(x) FROM (SELECT version FROM site_editor_draft WHERE id = 1) x'));
    const r = await p.evaluate(async (ver) => {
      const put = await fetch('/api/v1/admin/site-editor/draft', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ document: { v: 1, text: {}, images: {}, styles: {}, tokens: {} }, version: ver }) });
      const pub = await fetch('/api/v1/admin/site-editor/publish', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ note: 'Desktop E2E cleanup' }) });
      return [put.status, pub.status];
    }, d.version);
    assert.deepEqual(r, [200, 200]);
  });

  /* 14–15 -------------------------------------------------------------- */
  await step('14–15 Christmas mode switched in the desktop app → same setting in the Web Admin Panel and website', async () => {
    await ctl('/__test/emit?channel=navigate&payload=/admin');
    await p.getByText('Christmas Mode').first().click();
    await p.waitForFunction(() => document.documentElement.dataset.theme === 'christmas', null, { timeout: 8000 });
    assert.equal(sql('SELECT christmas_mode FROM site_settings'), 't');
    await w.goto(`${WEB}/admin`, { waitUntil: 'networkidle' });
    assert.equal(await w.locator('label', { hasText: 'Christmas Mode' }).locator('input').isChecked(), true);
    assert.equal(await w.evaluate(() => document.documentElement.dataset.theme), 'christmas');
    // switch it back off from the WEB panel → the desktop app follows after a refresh/focus
    await w.getByText('Christmas Mode').first().click(); await w.waitForTimeout(800);
    assert.equal(sql('SELECT christmas_mode FROM site_settings'), 'f');
    await ctl('/__test/emit?channel=refresh&payload=1');
    await p.waitForFunction(() => document.documentElement.dataset.theme === 'regular', null, { timeout: 8000 });
  });

  /* 16–17 -------------------------------------------------------------- */
  await step('16–17 close and reopen the app: session restored from encrypted storage, data intact, no login', async () => {
    await ctx.close(); await stopHarness();
    await startHarness(); await launchApp();
    await p.waitForURL((u) => u.pathname === '/admin', { timeout: 10000 });
    assert.ok(!(await p.getByTestId('desktop-login').count()));
    await ctl('/__test/emit?channel=navigate&payload=/admin/products');
    await p.locator('tbody tr', { hasText: product }).first().waitFor();
    assert.equal(+sql(`SELECT longevity_pct FROM products WHERE slug = '${product}'`), LONGEVITY + 1);
  });

  /* 18 ----------------------------------------------------------------- */
  await step('18 network loss: offline banner, failed save reported (no false success, form kept), auto-reconnect, retry works', async () => {
    await p.locator('tbody tr', { hasText: product }).first().click();
    await p.getByLabel('Longevity %').waitFor();
    await ctl('/__test/network?down=1');
    await p.getByTestId('desktop-offline').waitFor({ timeout: 10000 });
    await p.screenshot({ path: `${SHOTS}/desk-18-offline.png` });
    await p.getByLabel('Longevity %').fill('12');
    await p.getByRole('button', { name: 'Պահպանել' }).click();
    await p.locator('[role=dialog] [role=alert], [role=dialog] .alert, [role=alert]').first().waitFor({ timeout: 8000 });
    assert.ok(await p.locator('[role=dialog]').count() === 1, 'dialog closed as if saved');
    assert.equal(await p.getByLabel('Longevity %').inputValue(), '12', 'typed value lost');
    assert.equal(+sql(`SELECT longevity_pct FROM products WHERE slug = '${product}'`), LONGEVITY + 1, 'server data changed while offline');
    await ctl('/__test/network?down=0');
    await p.getByTestId('desktop-offline').waitFor({ state: 'detached', timeout: 15000 });
    await p.getByTestId('desktop-notice').waitFor();
    await p.getByRole('button', { name: 'Պահպանել' }).click();
    await p.waitForFunction(() => !document.querySelector('[role=dialog]'), null, { timeout: 10000 });
    assert.equal(+sql(`SELECT longevity_pct FROM products WHERE slug = '${product}'`), 12);
  });
  await step('18b session revoked on the server (e.g. password changed) → the app returns to sign-in', async () => {
    sql(`DELETE FROM sessions WHERE client = 'desktop' AND user_id = (SELECT id FROM users WHERE email = '${ADMIN.email}')`);
    await ctl('/__test/emit?channel=navigate&payload=/admin/orders');
    await p.getByTestId('desktop-login').waitFor({ timeout: 10000 });
    assert.equal((await ctl('/__test/state')).token, null);
  });
  await step('18c sign in again and sign out: token and encrypted file removed', async () => {
    await p.getByTestId('desktop-email').fill(ADMIN.email); await p.getByTestId('desktop-password').fill(ADMIN.password);
    await p.getByTestId('desktop-submit').click(); await p.waitForURL((u) => u.pathname.startsWith('/admin'));
    assert.equal(new URL(p.url()).pathname, '/admin/orders', 'returns to the page that needed sign-in');
    await p.getByTestId('desktop-logout').click();
    await p.getByTestId('desktop-login').waitFor();
    const st = await ctl('/__test/state');
    assert.equal(st.token, null); assert.equal(st.file, null);
  });

  console.log('\npage errors:', errors.length ? errors.slice(0, 5) : 'none');
  const failed = res.filter(([, ok]) => !ok).length;
  console.log(`${res.length - failed}/${res.length} passed`);
  await browser.close(); await stopHarness();
  process.exit(failed ? 1 : 0);
})().catch(async (e) => { console.error(e); await stopHarness(); process.exit(1); });
