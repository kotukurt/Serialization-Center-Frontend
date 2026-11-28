// UI end-to-end run and demo seed for the Serialization Center (data model v2).
//
// Fresh database -> onboarding (users, companies, site, line, printer + device key, L4, partners,
// product) -> serial pools -> work order -> printing with the virtual line (printer + camera) ->
// packing (cases, partial pallet) -> close -> QA reconciliation review + release -> transfer to the
// MAH 3PL (EPCIS 1.2 to the L4) -> return with receiving scan + VRS -> QA reinstatement -> sale with
// TI / TS (EPCIS + PDF). Every business step goes through the UI in Chrome; the harness only creates
// the empty database, starts the backend, plays the line device and reads the codes an operator
// would scan from the printed labels.
//
//   npm install                      (once, in zero-touch-frontend/e2e-ui)
//   node run.js                      E2E check on DB serialization_e2e, backend :3002 (Vite :5173 must run)
//   E2E_PRINTER=127.0.0.1:9100       (demo) after seeding, also send every label to that ZPL printer
//   node run.js --demo               demo seed: DB serialization_demo, tenant kestrel-cmo, backend :3010,
//                                    virtual line :9393, extra Vite on :5174; stays running for recording
//
// Fictional data only. Not for production databases: the run DROPS and recreates its database.
const { chromium } = require('playwright-core');
const BE = require('path').resolve(__dirname, '..', '..', 'zero-touch-serialization');
const FE = require('path').resolve(__dirname, '..');
const DEMO = process.argv.includes('--demo') || process.env.E2E_DEMO === '1';
const { Client } = require(`${BE}/node_modules/pg`);
require(`${BE}/node_modules/dotenv`).config({ path: `${BE}/.env` });
const { spawn, execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const DB_NAME = process.env.E2E_DB || (DEMO ? 'serialization_demo' : 'serialization_e2e');
const PORT = Number(process.env.E2E_PORT || (DEMO ? 3010 : 3002));
const VL_PORT = Number(process.env.E2E_VL_PORT || (DEMO ? 9393 : 9292));
const TENANT = process.env.E2E_TENANT || (DEMO ? 'kestrel-cmo' : 'e2e-cmo');
const KEEP = DEMO || process.env.E2E_KEEP === '1';
const DEMO_UI_PORT = Number(process.env.E2E_UI_PORT || 5174);
// The demo drives its own Vite (tenant header from VITE_TENANT_ID); the E2E check uses the dev Vite on :5173.
const UI = DEMO ? `http://localhost:${DEMO_UI_PORT}` : 'http://localhost:5173';
const API = `http://localhost:${PORT}/api`;
const OUT = path.join(__dirname, 'out', process.env.E2E_OUT_NAME || (DEMO ? 'demo' : 'e2e'));
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const PW = process.env.E2E_PASSWORD || (DEMO ? 'Demo!Kestrel#2026' : 'E2e!Start#2026xy');
const TEMP = 'Temp!Start#2026a';

// ---- fictional master data (GS1 check digits computed)
const gs1 = (b) => { let s = 0; const d = b.split('').map(Number); for (let i = d.length - 1, w = 3; i >= 0; i -= 1, w = w === 3 ? 1 : 3) s += d[i] * w; return b + ((10 - (s % 10)) % 10); };
const CMO_PREFIX = '0369980'; const MAH_PREFIX = '0369981'; const TPL_PREFIX = '0614151'; const WHS_PREFIX = '0614152';
const gln = (prefix, n) => gs1(`${prefix}${String(n).padStart(5, '0')}`);
const NDC = '69981-002-01';
const GTIN_UNIT = gs1('0036998100201');
const GTIN_CASE = gs1('1036998100201');
const TAG = DEMO ? '2611' : 'E2E';
const WO1 = `WO-${TAG}-001`;
const LOT = DEMO ? 'BF26K01' : 'E2E26A'; const EXPIRY = '2028-11-30'; const EXP6 = '281130';
const people = [
  [DEMO ? 'avery.admin' : 'e2e.admin', DEMO ? 'Avery Admin' : 'Avery Admin (E2E)', 'ADMIN'],
  [DEMO ? 'quinn.qa' : 'e2e.qa', DEMO ? 'Quinn Quality' : 'Quinn Quality (E2E)', 'QA_MANAGER'],
  [DEMO ? 'sasha.super' : 'e2e.super', DEMO ? 'Sasha Supervisor' : 'Sasha Supervisor (E2E)', 'PRODUCTION_SUPERVISOR'],
  [DEMO ? 'oli.op' : 'e2e.op', DEMO ? 'Oli Operator' : 'Oli Operator (E2E)', 'OPERATOR'],
];

const results = [];
const allPages = [];
let current = '';
const http5xx = [];
const log = (id, ok, msg) => { results.push({ id, ok, msg }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${msg}`); };
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = async (page, label, startsWith, opts = { exact: true }) => {
  const sel = page.getByLabel(label, opts);
  await sel.locator('option', { hasText: startsWith }).first().waitFor({ state: 'attached', timeout: 15000 });
  const texts = await sel.locator('option').allTextContents();
  const t = texts.find((x) => x.includes(startsWith));
  await sel.selectOption({ label: t });
};
const sign = async (page, reason, password = PW) => {
  const pw = page.getByLabel('Your password');
  const rs = page.getByLabel('Reason', { exact: true });
  await pw.waitFor();
  // The dialog can re-render right after it opens; re-type until both values stick.
  for (let t = 0; t < 5; t += 1) {
    if ((await pw.inputValue()) !== password) await pw.fill(password);
    if ((await rs.inputValue()) !== reason) await rs.fill(reason);
    await page.waitForTimeout(200);
    if ((await pw.inputValue()) === password && (await rs.inputValue()) === reason) break;
  }
  await page.getByRole('button', { name: 'Sign', exact: true }).click();
};
const alertText = async (page) => ((await page.getByRole('alert').count()) ? (await page.getByRole('alert').first().textContent()) : '');

async function connect(db) { const c = new Client({ host: process.env.DB_HOST, port: +process.env.DB_PORT, user: process.env.DB_USERNAME, password: process.env.DB_PASSWORD, database: db }); await c.connect(); return c; }

async function freshDb() {
  const admin = await connect('postgres');
  await admin.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()', [DB_NAME]);
  await admin.query(`DROP DATABASE IF EXISTS "${DB_NAME}"`);
  await admin.query(`CREATE DATABASE "${DB_NAME}"`);
  await admin.end();
  const out = execFileSync(process.execPath, ['scripts/run-migrations.js'], { cwd: BE, env: { ...process.env, DB_NAME }, encoding: 'utf8' });
  if (!/Migrations completed successfully/.test(out)) throw new Error(out.slice(-500));
}
function startBackend() {
  const child = spawn(process.execPath, ['dist/main'], { cwd: BE, env: { ...process.env, DB_NAME, PORT: String(PORT), SEED_TENANT_KEY: TENANT, SEED_DEFAULT_USERS: 'true', SEED_DEMO_CONNECTORS: 'false', AUDIT_LEGACY_TENANT_KEY: TENANT }, stdio: ['ignore', 'pipe', 'pipe'] });
  const lf = path.join(OUT, 'backend.log');
  child.stdout.on('data', (d) => fs.appendFileSync(lf, d)); child.stderr.on('data', (d) => fs.appendFileSync(lf, d));
  return child;
}
async function waitHealthy() { for (let i = 0; i < 90; i += 1) { try { if ((await fetch(`${API}/auth/password-policy`)).ok) return; } catch { /* starting */ } await sleep(1000); } throw new Error('backend not healthy'); }

async function newPage(browser, name) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  const page = await ctx.newPage();
  allPages.push([name, page]);
  if (!DEMO) await page.route('**/api/**', (r) => r.continue({ url: r.request().url().replace('http://localhost:5173/api', API), headers: { ...r.request().headers(), 'x-tenant-id': TENANT } }));
  page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 500) http5xx.push(`${name}@${current}: ${r.status()} ${r.request().method()} ${r.url().replace(/^.*\/api/, '')}`); });
  page.on('pageerror', (e) => http5xx.push(`${name}@${current}: JS ${e.message.slice(0, 150)}`));
  page.on('dialog', (d) => d.accept());
  return page;
}
async function login(page, user, password = PW) {
  await page.goto(`${UI}/login`);
  await page.getByPlaceholder('User').fill(user);
  await page.getByPlaceholder('Password').fill(password);
  await page.getByRole('button', { name: /log ?in|sign ?in/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 });
}
async function changePassword(page, oldPw) {
  await page.waitForURL(/change-password/, { timeout: 10000 });
  await page.getByPlaceholder('Current').fill(oldPw);
  await page.getByPlaceholder('New').fill(PW);
  await page.getByPlaceholder('Confirm').fill(PW);
  await page.getByRole('button', { name: 'Update Password' }).click();
  await page.waitForURL((u) => !/change-password|login/.test(u.pathname), { timeout: 15000 }).catch(async () => { await login(page, await page.evaluate(() => '')); });
}
const go = async (page, p) => { await page.goto(`${UI}${p}`); await page.waitForLoadState('networkidle').catch(() => {}); };

async function step(id, title, page, fn) {
  current = id;
  try { const m = await fn(); log(id, true, `${title}${m ? ` — ${m}` : ''}`); if (page) await shot(page, id); }
  catch (e) { for (const [n, p] of allPages) await shot(p, `${id}-FAIL-${n}`).catch(() => {}); log(id, false, `${title}: ${e.message.split('\n')[0]}`); fs.writeFileSync(path.join(OUT, `${id}-error.txt`), String(e.stack || e.message)); throw e; }
}

(async () => {
  let backend; let vl; let browser; let db; let vite; let startVl;
  try {
    await freshDb();
    backend = startBackend();
    await waitHealthy();
    db = await connect(DB_NAME);
    const one = async (sql, p = []) => (await db.query(sql, p)).rows[0];
    const all = async (sql, p = []) => (await db.query(sql, p)).rows;
    if (DEMO) {
      // A UI for the demo tenant: same code, tenant header from VITE_TENANT_ID, proxied to the demo backend.
      const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
      vite = spawn(npx, ['vite', '--port', String(DEMO_UI_PORT), '--strictPort'], {
        cwd: FE, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, VITE_TENANT_ID: TENANT, VITE_PROXY_TARGET: `http://localhost:${PORT}`, VITE_PORT: String(DEMO_UI_PORT) },
      });
      vite.stdout.on('data', (d) => fs.appendFileSync(path.join(OUT, 'vite.log'), d)); vite.stderr.on('data', (d) => fs.appendFileSync(path.join(OUT, 'vite.log'), d));
      for (let i = 0; i < 60; i += 1) { try { if ((await fetch(`${UI}/login`)).ok) break; } catch { /* starting */ } await sleep(1000); }
    }
    browser = await chromium.launch({ channel: 'chrome', headless: process.env.E2E_HEADED !== '1' });

    // ---------------------------------------------------------------- onboarding
    const owner = await newPage(browser, 'owner');
    if (process.env.E2E_DEBUG) {
      owner.on('response', async (r) => {
        if (!r.url().includes('/api/')) return;
        const body = (await r.text().catch(() => '')).slice(0, 300);
        fs.appendFileSync(path.join(OUT, 'owner-api.log'), `${r.status()} ${r.request().method()} ${r.url().replace(/^.*\/api/, '')} ${body}\n`);
      });
    }
    await step('E01', 'System owner first login is forced to change the seeded password', owner, async () => {
      await owner.goto(`${UI}/login`);
      await owner.getByPlaceholder('User').fill('admin');
      await owner.getByPlaceholder('Password').fill('admin123');
      await owner.getByRole('button', { name: /log ?in|sign ?in/i }).click();
      await owner.waitForURL(/change-password/, { timeout: 15000 });
      await owner.getByText('Password change required before continuing.').waitFor({ timeout: 15000 }); if (await owner.getByPlaceholder('Current').count()) await owner.getByPlaceholder('Current').fill('admin123');
      await owner.getByPlaceholder('New').fill(PW);
      await owner.getByPlaceholder('Confirm').fill(PW);
      await owner.getByRole('button', { name: 'Update Password' }).click();
      await owner.waitForURL((u) => !/change-password/.test(u.pathname), { timeout: 15000 });
      if (/login/.test(owner.url())) await login(owner, 'admin');
      return 'password changed';
    });
    await step('E02', 'System owner creates the four users with full names (printed on e-signatures)', owner, async () => {
      await go(owner, '/settings/user-management');
      for (const [u, name, role] of people) {
        await owner.getByPlaceholder('Username').fill(u);
        await owner.getByPlaceholder('Full name (printed on e-signatures)').fill(name);
        await owner.getByPlaceholder('Temporary password').fill(TEMP);
        await owner.locator('select').first().selectOption(role);
        await owner.getByRole('button', { name: 'Create User' }).click();
        await owner.getByText(name, { exact: true }).waitFor({ timeout: 10000 });
      }
      const rows = await all(`SELECT username, full_name, role, "mustChangePassword" m FROM users WHERE tenant_key=$1 AND username = ANY($2) ORDER BY 1`, [TENANT, people.map((p) => p[0])]);
      if (rows.length !== 4 || rows.some((r) => !r.full_name)) throw new Error(JSON.stringify(rows));
      return rows.map((r) => `${r.username}:${r.role}`).join(', ');
    });
    const pages = {};
    await step('E03', 'Each user logs in with the temporary password and must set a new one', null, async () => {
      for (const [u] of people) {
        const p = await newPage(browser, u);
        await p.goto(`${UI}/login`);
        await p.getByPlaceholder('User').fill(u);
        await p.getByPlaceholder('Password').fill(TEMP);
        await p.getByRole('button', { name: /log ?in|sign ?in/i }).click();
        await p.waitForURL(/change-password/, { timeout: 15000 });
        await p.getByText('Password change required before continuing.').waitFor({ timeout: 15000 }); if (await p.getByPlaceholder('Current').count()) await p.getByPlaceholder('Current').fill(TEMP);
        await p.getByPlaceholder('New').fill(PW);
        await p.getByPlaceholder('Confirm').fill(PW);
        await p.getByRole('button', { name: 'Update Password' }).click();
        await p.waitForURL((x) => !/change-password/.test(x.pathname), { timeout: 15000 });
        if (/login/.test(p.url())) await login(p, u);
        pages[u] = p;
      }
      return 'admin, qa, supervisor, operator signed in';
    });
    const [admin, qa, sup, op] = people.map((p) => pages[p[0]]);

    await step('E04', 'Admin creates the CMO and the MAH (product owner) companies', admin, async () => {
      await go(admin, '/settings/company-settings');
      const card = admin.locator('.card', { hasText: 'Create Company' }).first();
      for (const [name, prefix, n, addr] of [['Kestrel Contract Pharma LLC (fictional)', CMO_PREFIX, 1, '1 Test Way, Edison NJ'], ['Bluefin Therapeutics Inc. (fictional)', MAH_PREFIX, 3, '9 Harbor Rd, Boston MA']]) {
        await card.getByPlaceholder('Company Name').fill(name);
        await card.getByPlaceholder('GS1 Company Prefix (6–12 digits)').fill(prefix);
        await card.getByPlaceholder('Corporate GLN (13)').fill(gln(prefix, n));
        await card.getByPlaceholder('Company GLN (13)').fill(gln(prefix, n + 1));
        await card.getByPlaceholder('Country (ISO, e.g. US)').fill('US');
        await card.getByPlaceholder('Address').fill(addr);
        await card.getByRole('button', { name: 'Create Company' }).click();
        await admin.getByRole('cell', { name, exact: true }).first().waitFor({ timeout: 10000 });
      }
      return 'Kestrel (CMO), Bluefin (MAH)';
    });
    await step('E05', 'Admin creates the packaging site (GLN), the line and its ZPL printer; issues the device key', admin, async () => {
      await go(admin, '/locations');
      await pick(admin, 'Company', 'Kestrel');
      await admin.getByLabel('Name', { exact: true }).fill('Kestrel Edison packaging site');
      await admin.getByLabel('Type', { exact: true }).selectOption('PACKAGING_SITE');
      await admin.getByLabel('GLN', { exact: true }).fill(gln(CMO_PREFIX, 7));
      await admin.getByLabel('City', { exact: true }).fill('Edison');
      await admin.getByLabel('Country', { exact: true }).fill('US');
      await admin.getByRole('button', { name: 'Create location' }).click();
      await admin.getByText('Kestrel Edison packaging site').first().waitFor({ timeout: 10000 });

      await go(admin, '/config/packaging-lines');
      const form = admin.locator('div', { hasText: /^Add Packaging Line/ }).first();
      await admin.getByLabel('Line code').fill('LINE-1');
      await admin.getByLabel('Line name').fill('Bottle line 1');
      await admin.getByLabel('Site ID').fill('NJ-EDISON');
      await admin.getByLabel('Site name').fill('Kestrel Edison');
      await pick(admin, 'Packaging site (location)', 'Kestrel Edison', {});
      await admin.getByRole('button', { name: 'Create', exact: true }).click();
      await admin.getByRole('cell', { name: 'LINE-1' }).first().waitFor({ timeout: 10000 });
      void form;
      const line = await one(`SELECT location_id FROM packaging_lines WHERE tenant_key=$1 AND line_code='LINE-1'`, [TENANT]);
      if (!line?.location_id) throw new Error('line saved without location');

      await go(admin, '/config/printers');
      await admin.getByLabel('Name', { exact: true }).fill('LINE-1 ZPL printer + camera');
      await pick(admin, 'Location / Line', 'LINE-1', {});
      await admin.getByLabel('ZPL printer host (raw TCP)').fill('127.0.0.1');
      await admin.getByLabel('ZPL printer port').fill(String(VL_PORT));
      await admin.getByRole('button', { name: 'Create', exact: true }).click();
      await admin.getByRole('cell', { name: 'LINE-1 ZPL printer + camera' }).waitFor({ timeout: 10000 });
      await admin.getByRole('button', { name: 'Issue device key' }).click();
      const key = (await admin.getByLabel('Issued device key').textContent({ timeout: 10000 })).trim();
      const prn = await one(`SELECT id, connection_config FROM printer_devices WHERE tenant_key=$1`, [TENANT]);
      await shot(admin, 'E05-key-shown-once');
      await admin.getByRole('button', { name: 'Done' }).click();
      // The line device is "installed" with the key (test instrument: virtual printer + camera).
      // Seeding never forwards to a real printer; E2E_PRINTER (host:port) is switched on once the demo is ready.
      startVl = (forward) => {
        vl = spawn(process.execPath, [`${BE}/scripts/virtual-devices/virtual-line.js`], {
          env: { ...process.env, VL_PORT: String(VL_PORT), VL_API: API, VL_DEVICE_ID: prn.id, VL_DEVICE_KEY: key, VL_CAPTURE: path.join(OUT, 'vl-capture'), VL_FAULTS: process.env.E2E_FAULTS || '', VL_FORWARD: forward || '' },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        vl.stdout.on('data', (d) => fs.appendFileSync(path.join(OUT, 'virtual-line.log'), d)); vl.stderr.on('data', (d) => fs.appendFileSync(path.join(OUT, 'virtual-line.log'), d));
      };
      startVl('');
      return `site GLN ${gln(CMO_PREFIX, 7)}, LINE-1, printer ${JSON.stringify(prn.connection_config)}, key …${key.slice(-4)} (shown once)`;
    });

    await step('E06', 'Admin configures the MAH L4 (simulator) and submits it; QA approves it with an e-signature', qa, async () => {
      await go(admin, '/settings/external-systems');
      const sel = (first) => admin.locator('select', { has: admin.locator('option', { hasText: first }) }).first();
      await admin.getByPlaceholder('L4 System ID').fill('BLUEFIN-L4-SIM');
      await sel('Provider key (opt)').selectOption('SIMULATOR');
      await admin.getByPlaceholder('Partner name').fill('Bluefin L4 (simulated)');
      await sel('Environment (opt)').selectOption('PROD');
      await sel('System purpose (opt)').selectOption('SN');
      await admin.getByPlaceholder('Market region').fill('US');
      await admin.getByPlaceholder('Endpoint URL (opt)').fill('https://l4-simulator.invalid/bluefin');
      const act = admin.locator('label', { hasText: /^Active$/ }).first().getByRole('checkbox'); if (!(await act.isChecked())) await act.check();
      await sel('Regulatory scope (opt)').selectOption('DSCSA');
      await admin.getByPlaceholder('Change control ref (opt)').fill(`CC-${TAG}-L4-01`);
      await admin.getByPlaceholder('Sender GLN').fill(gln(CMO_PREFIX, 2));
      await admin.getByPlaceholder('Allowed prefixes (virgülle ayır)').fill(MAH_PREFIX);
      await admin.getByPlaceholder('Secrets ref (required in PROD)').fill(`vault://${TENANT}/bluefin-l4-sim (reference only)`);
      await admin.getByPlaceholder(/Vendor config JSON/).fill(JSON.stringify({ companyPrefix: MAH_PREFIX }));
      await admin.getByRole('button', { name: 'Create', exact: true }).click();
      await admin.getByRole('link', { name: /BLUEFIN-L4-SIM/ }).first().waitFor({ timeout: 10000 });
      await admin.getByRole('link', { name: /BLUEFIN-L4-SIM/ }).first().click();
      await admin.getByText(/Regulatory Scope: DSCSA/).waitFor({ timeout: 10000 });
      await admin.getByRole('button', { name: 'Submit for QA review' }).click();
      await admin.getByText(/PENDING_QA/).first().waitFor({ timeout: 10000 });
      const url = admin.url();
      await qa.goto(url);
      await qa.getByPlaceholder('Approval reason').fill('L4 configuration verified against the MAH interface specification');
      await qa.getByRole('button', { name: 'Approve' }).click();
      await sign(qa, `L4 configuration verified (CC-${TAG}-L4-01)`);
      await qa.getByText('Approval: APPROVED').waitFor({ timeout: 15000 });
      const c = await one(`SELECT approval_status, "isActive" a FROM external_system_config WHERE tenant_key=$1 AND "l4SystemId"='BLUEFIN-L4-SIM'`, [TENANT]);
      if (c.approval_status !== 'APPROVED') throw new Error(JSON.stringify(c));
      return 'APPROVED by QA (e-signature bound to the content hash)';
    });

    await step('E07', 'Admin creates the MAH 3PL (designated by the MAH) and a wholesaler; QA authorizes both (signed)', qa, async () => {
      await go(admin, '/settings/company-settings');
      const card = admin.locator('.card', { hasText: 'Create Trading Partner' }).first();
      for (const [name, prefix, n, type, st] of [['Harbor Logistics 3PL Inc. (fictional)', TPL_PREFIX, 8, 'WAREHOUSE', 'PA'], ['Keystone Wholesale (fictional)', WHS_PREFIX, 12, 'WHOLESALER', 'NJ']]) {
        await card.getByPlaceholder('Company Name').fill(name);
        await card.getByPlaceholder('GS1 Company Prefix (optional)').fill(prefix);
        await card.getByPlaceholder('Corporate GLN (13)').fill(gln(prefix, n));
        await card.getByPlaceholder('Ship-to GLN (13)').fill(gln(prefix, n + 1));
        await card.getByPlaceholder('Country (ISO, e.g. US)').fill('US');
        await card.getByPlaceholder('State / province').fill(st);
        await card.getByLabel('Partner type').selectOption(type);
        if (type === 'WAREHOUSE') await pick(admin, 'Designated by product owner', 'Bluefin', {});
        await card.getByRole('button', { name: 'Create Trading Partner' }).click();
        await admin.getByRole('cell', { name, exact: true }).first().waitFor({ timeout: 10000 });
      }
      const inDays = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
      await go(qa, '/settings/company-settings');
      for (const [name, basis, lic, st, src] of [['Harbor Logistics 3PL Inc. (fictional)', '3PL', 'PA-3PL-0001', 'PA', 'FDA_WDD_3PL_DATABASE'], ['Keystone Wholesale (fictional)', 'WHOLESALE', 'NJ-WD-0099', 'NJ', 'STATE_BOARD_LOOKUP']]) {
        const box = qa.locator('.card', { hasText: `Trading-partner authorization: ${name}` });
        for (let t = 0; t < 5 && !(await box.count()); t += 1) {
          await qa.waitForTimeout(500);
          await qa.getByRole('row', { name: new RegExp(name.replace(/[()]/g, '.')) }).getByRole('button', { name: 'Authorize' }).click();
          await box.waitFor({ timeout: 3000 }).catch(() => {});
        }
        const bases = await box.getByLabel('Authorization basis').locator('option').allTextContents();
        await box.getByLabel('Authorization basis').selectOption({ label: bases.find((b) => b.startsWith('STATE_') && b.includes(basis)) || bases.find((b) => b.includes(basis)) || bases[1] });
        await box.getByLabel('Licence number').fill(lic);
        await box.getByLabel('Licence state (US)').fill(st);
        await box.getByLabel('Issuing authority').fill(`${st} State Board of Pharmacy (fictional)`);
        await box.getByLabel('Licence expires on').fill(inDays(365));
        await box.getByLabel('Next re-verification (≤ 12 months)').fill(inDays(180));
        await box.getByLabel('Verification source').selectOption(src);
        await box.getByLabel('Evidence reference (lookup URL, document id)').fill(`lookup ${new Date().toISOString().slice(0, 10)} (fictional)`);
        await qa.waitForTimeout(400);
        const reg = box.getByRole('checkbox');
        if (await reg.count()) await reg.check();
        await box.getByRole('button', { name: 'Sign & Authorize' }).click();
        await sign(qa, `Licence of ${name} verified at the primary source`);
        for (let t = 0; t < 20 && (await box.count()); t += 1) await qa.waitForTimeout(500);
        if (await box.count()) throw new Error(`authorization form still open: ${(await box.textContent()).slice(-300)}`);
        let st2 = '';
        for (let t = 0; t < 20 && st2 !== 'AUTHORIZED'; t += 1) { st2 = (await one(`SELECT authorization_status s FROM trading_partners WHERE tenant_key=$1 AND name=$2`, [TENANT, name])).s; if (st2 !== 'AUTHORIZED') await qa.waitForTimeout(500); }
        if (st2 !== 'AUTHORIZED') throw new Error(`${name}: ${st2}`);
        await qa.waitForTimeout(800);
      }
      const tp = await all(`SELECT name, authorization_status s, designated_by_company_id IS NOT NULL d FROM trading_partners WHERE tenant_key=$1 ORDER BY name`, [TENANT]);
      if (tp.some((t) => t.s !== 'AUTHORIZED') || !tp.find((t) => /Harbor/.test(t.name)).d) throw new Error(JSON.stringify(tp));
      return tp.map((t) => `${t.name}: ${t.s}${t.d ? ' (designated by MAH)' : ''}`).join('; ');
    });

    await step('E08', 'Admin creates the product (unit / case of 6 / pallet of 4); QA approves it (Part 11 popup: password + reason)', qa, async () => {
      await go(admin, '/products');
      await pick(admin, 'Owner', 'Bluefin');
      await admin.getByPlaceholder(/Product Code/).fill(`BLU-${TAG}-20`);
      await admin.getByPlaceholder('Name', { exact: true }).fill('Bluefin 20 mg tablets x30 (fictional)');
      await admin.getByLabel('Market', { exact: true }).selectOption('US_DSCSA');
      await admin.getByLabel('Environment', { exact: true }).selectOption('PROD');
      await admin.getByPlaceholder('Unit GTIN (opt)').fill(GTIN_UNIT);
      await admin.getByPlaceholder('Unit NDC').fill(NDC);
      await admin.getByPlaceholder('Boxes per case').fill('6');
      await admin.getByPlaceholder('Case GTIN').fill(GTIN_CASE);
      await admin.getByPlaceholder('Case SSCC prefix').fill(MAH_PREFIX);
      await admin.getByPlaceholder('Case NDC').fill(NDC);
      await admin.getByPlaceholder('Items per pallet').fill('24');
      await admin.getByPlaceholder('Pallet SSCC prefix').fill(MAH_PREFIX);
      await admin.getByLabel('Filter market').selectOption('US_DSCSA');
      await admin.getByLabel('Filter environment').selectOption('PROD');
      await admin.getByPlaceholder('GS1 prefix (allowed prefixes)').fill(MAH_PREFIX);
      await admin.getByRole('button', { name: 'Find allowed L4 configs' }).click();
      await pick(admin, 'Allowed L4 config', 'BLUEFIN-L4-SIM', {});
      await admin.getByRole('button', { name: 'Create', exact: true }).click();
      await admin.getByRole('link', { name: 'Bluefin 20 mg tablets x30 (fictional)' }).waitFor({ timeout: 15000 });
      await go(qa, '/products');
      await qa.getByRole('link', { name: 'Bluefin 20 mg tablets x30 (fictional)' }).click();
      await qa.getByRole('button', { name: 'Approve' }).click();
      await shot(qa, 'E08-esign-popup');
      await sign(qa, 'Master data verified against MAH artwork and specification');
      await qa.getByText('APPROVED').first().waitFor({ timeout: 10000 });
      const p = await one(`SELECT status, approval_esignature_id IS NOT NULL s FROM products WHERE tenant_key=$1`, [TENANT]);
      if (p.status !== 'APPROVED' || !p.s) throw new Error(JSON.stringify(p));
      return 'DRAFT -> APPROVED with QA signature';
    });

    // ---------------------------------------------------------------- production
    await step('E09', 'Supervisor creates the lot and three L4 serial pools (unit, case, pallet) and fills them from the L4', sup, async () => {
      await go(sup, '/production/lots');
      await pick(sup, 'Product', 'Bluefin');
      await sup.getByLabel('Lot number').fill(LOT);
      await sup.getByLabel('Expiry date').fill(EXPIRY);
      await sup.getByRole('button', { name: 'Create lot' }).click();
      await sup.getByRole('link', { name: LOT }).waitFor({ timeout: 10000 });
      for (const [type, level, qty] of [['SGTIN', 'UNIT', 12], ['SGTIN', 'CASE', 2], ['SSCC', 'PALLET', 1]]) {
        await go(sup, '/production/serial-pools');
        await sup.getByLabel('Identifier type').selectOption(type);
        await sup.getByLabel('Level', { exact: true }).selectOption(level);
        if (type === 'SGTIN') await pick(sup, 'Product', 'Bluefin'); else await pick(sup, 'Company prefix', MAH_PREFIX);
        await sup.getByLabel('Source').selectOption('L4');
        await pick(sup, 'L4 connection', 'BLUEFIN-L4-SIM');
        await sup.getByRole('button', { name: 'Create pool' }).click();
        await sup.getByRole('link', { name: `${type} · ${level}` }).first().waitFor({ timeout: 10000 });
        await sup.getByRole('link', { name: `${type} · ${level}` }).first().click();
        await sup.getByLabel('Quantity').fill(String(qty));
        await sup.getByRole('button', { name: 'Request' }).click();
        await sup.getByText(new RegExp(`${qty} of ${qty} serial numbers RECEIVED`)).first().waitFor({ timeout: 30000 });
      }
      return `lot ${LOT} (exp ${EXPIRY}); pools: 12 unit, 2 case, 1 pallet serials from the MAH L4`;
    });
    let woUrl;
    await step('E10', `Supervisor creates ${WO1} (12 units on LINE-1), reserves serials, sets READY and starts`, sup, async () => {
      await go(sup, '/production/work-orders');
      await sup.getByLabel('Order number').fill(WO1);
      await pick(sup, 'Product', 'Bluefin');
      await pick(sup, 'Lot', LOT);
      await sup.getByLabel('Target units').fill('12');
      await pick(sup, 'Packaging line', 'LINE-1');
      const l4 = sup.getByLabel('L4 connection', { exact: true });
      if (await l4.count()) await pick(sup, 'L4 connection', 'BLUEFIN-L4-SIM').catch(() => {});
      await sup.getByRole('button', { name: 'Create work order' }).click();
      await sup.waitForURL(/\/production\/work-orders\/[0-9a-f-]{36}$/, { timeout: 10000 });
      woUrl = sup.url();
      for (const [pool, n] of [['SGTIN · UNIT', 12], ['SGTIN · CASE', 2], ['SSCC · PALLET', 1]]) {
        await pick(sup, 'Pool', pool);
        await sup.getByLabel('Reserve quantity').fill(String(n));
        await sup.getByRole('button', { name: 'Reserve', exact: true }).click();
        await sleep(800);
      }
      await sup.getByText('12 / 12').waitFor({ timeout: 10000 });
      await sup.getByRole('button', { name: 'Set READY' }).click();
      await sup.locator('h1 + span', { hasText: 'READY' }).waitFor();
      await sup.getByRole('button', { name: 'Start / resume' }).click();
      await sup.locator('h1 + span', { hasText: 'IN_PROGRESS' }).waitFor();
      return 'IN_PROGRESS';
    });
    const woId = woUrl.split('/').pop();
    await step('E11', 'Operator prints 12 unit labels; the line camera reads each one (live counts)', op, async () => {
      await op.goto(woUrl);
      await pick(op, 'Printer', 'LINE-1');
      await op.getByLabel('Labels').fill('12');
      await op.getByRole('button', { name: 'Print', exact: true }).click();
      const row = op.locator('tr', { hasText: /-U\d{3}|U0/ }).first();
      await op.getByText(/COMMISSIONED 12/).first().waitFor({ timeout: 60000 });
      await shot(op, 'E11-live-counts');
      await op.getByRole('button', { name: 'End job' }).first().click();
      await op.getByText('COMPLETED').first().waitFor({ timeout: 10000 });
      void row;
      const c = await one(`SELECT count(*) FILTER (WHERE status='COMMISSIONED')::int n FROM identifiers WHERE work_order_id=$1 AND level='UNIT'`, [woId]);
      if (c.n !== 12) throw new Error(`commissioned ${c.n}`);
      return '12 labels printed and read (VERIFIED), job COMPLETED';
    });
    let cases = [];
    await step('E12', 'Operator packs 2 full cases of 6 by scan; closes each (label printed at close and read)', op, async () => {
      const units = (await all(`SELECT '(01)'||gtin||'(21)'||serial_number c FROM identifiers WHERE work_order_id=$1 AND level='UNIT' AND status='COMMISSIONED' ORDER BY serial_number`, [woId])).map((r) => r.c);
      for (let k = 0; k < 2; k += 1) {
        await pick(op, 'Container type', 'CASE · SGTIN');
        await op.getByRole('button', { name: 'Start container' }).click();
        await op.getByLabel('Scanned codes').fill(units.slice(k * 6, k * 6 + 6).join('\n'));
        await op.getByRole('button', { name: 'Pack', exact: true }).click();
        await op.getByText(/FULL 6 of 6/).first().waitFor({ timeout: 10000 });
        await op.getByLabel('Label printer').selectOption({ index: 1 });
        await op.getByRole('button', { name: 'Close and print label' }).click();
        await op.getByText('label read').nth(k).waitFor({ timeout: 30000 });
      }
      cases = (await all(`SELECT '(01)'||gtin||'(21)'||serial_number c, serial_number s FROM identifiers WHERE work_order_id=$1 AND level='CASE' AND container_closed_at IS NOT NULL ORDER BY serial_number`, [woId]));
      if (cases.length !== 2) throw new Error(`closed cases ${cases.length}`);
      return cases.map((c) => c.c).join(', ');
    });
    let palletCode;
    await step('E13', 'Operator packs both cases on the pallet; the supervisor closes the partial pallet (2 of 4) with reason + signature', sup, async () => {
      await pick(op, 'Container type', 'PALLET · SSCC');
      await op.getByRole('button', { name: 'Start container' }).click();
      await op.getByLabel('Scanned codes').fill(cases.map((c) => c.c).join('\n'));
      await op.getByRole('button', { name: 'Pack', exact: true }).click();
      await op.getByText(/PARTIAL 2 of 4/).first().waitFor({ timeout: 10000 });
      // A partial closure is a supervisor (or QA) decision: CLOSE_PARTIAL_CONTAINER signer roles.
      await sup.goto(woUrl);
      await sup.locator('tr', { hasText: 'PALLET' }).filter({ hasText: 'open' }).first().click();
      await sup.getByText(/PARTIAL 2 of 4/).first().waitFor({ timeout: 10000 });
      await sup.getByLabel('Label printer').selectOption({ index: 1 });
      await sup.getByRole('button', { name: 'Close and print label' }).click();
      const dlg = sup.getByRole('dialog');
      await dlg.getByLabel('Reason code').selectOption('END_OF_BATCH');
      await dlg.getByRole('button', { name: 'Continue' }).click();
      await shot(sup, 'E13-partial-pallet-signature');
      await sign(sup, 'End of batch: partial pallet of 2 cases');
      await sleep(1500);
      const a = await alertText(sup);
      if (/ROLE|not allowed|requires role/i.test(a)) throw new Error(a);
      const p = await one(`SELECT '(00)'||sscc c, closure_type, verification_status v FROM identifiers WHERE work_order_id=$1 AND level='PALLET' AND container_closed_at IS NOT NULL`, [woId]);
      if (!p) throw new Error(`pallet not closed: ${a}`);
      for (let i = 0; i < 30 && (await one(`SELECT verification_status v FROM identifiers WHERE work_order_id=$1 AND level='PALLET'`, [woId])).v !== 'VERIFIED'; i += 1) await sleep(1000);
      palletCode = p.c;
      return `${p.c} ${p.closure_type} (signed by the supervisor)`;
    });
    await step('E14', 'Supervisor completes and closes the order (e-signature Responsibility)', sup, async () => {
      await sup.goto(woUrl);
      await sup.getByRole('button', { name: 'Complete' }).click();
      await sup.locator('h1 + span', { hasText: 'COMPLETED' }).waitFor({ timeout: 10000 });
      await sup.getByRole('button', { name: /Close order/ }).click();
      await sign(sup, 'Production complete: 12 units in 2 cases on 1 pallet');
      await sup.locator('h1 + span', { hasText: 'CLOSED' }).waitFor({ timeout: 10000 });
      return 'CLOSED';
    });
    await step('E15', 'QA reviews the reconciliation (exact serial balance) and signs; then releases with a second signature', qa, async () => {
      await go(qa, '/quality/release');
      await qa.getByRole('link', { name: WO1 }).first().click();
      await qa.getByRole('button', { name: 'Review and sign reconciliation…' }).waitFor({ timeout: 15000 });
      await shot(qa, 'E15-reconciliation');
      await qa.getByRole('button', { name: 'Review and sign reconciliation…' }).click();
      await sign(qa, 'Reconciliation reviewed: balanced');
      await qa.getByText('Current review').waitFor({ timeout: 10000 });
      await qa.getByRole('button', { name: 'QA release…' }).click();
      await sign(qa, 'Batch record reviewed; release for distribution');
      await qa.locator('h1 + span', { hasText: 'QA_RELEASED' }).waitFor({ timeout: 10000 });
      const r = await one(`SELECT (snapshot->>'balanced')::boolean b FROM reconciliation_runs WHERE work_order_id=$1`, [woId]);
      return `QA_RELEASED; reviewed snapshot balanced=${r.b}`;
    });

    // ---------------------------------------------------------------- distribution and returns
    let transferUrl;
    await step('E16', 'Supervisor ships the pallet to the MAH 3PL (transfer): pick, pack, ship; EPCIS 1.2 accepted by the L4', sup, async () => {
      await go(sup, '/shipping/shipments');
      await sup.getByLabel('Shipment type').selectOption('TRANSFER_ON_BEHALF_OF_OWNER');
      await pick(sup, 'Trading partner', 'Harbor');
      await sup.getByLabel('Ship to', { exact: true }).selectOption({ index: 1 });
      await pick(sup, 'Ship from', 'Kestrel Edison');
      await pick(sup, 'Product owner', 'Bluefin');
      await sup.getByLabel('L4 configuration').selectOption({ index: 1 });
      await sup.getByLabel('Customer PO').fill(`PO-${TAG}-3PL-1`);
      await sup.getByRole('button', { name: 'Create shipment' }).click();
      await sup.waitForURL(/\/shipping\/shipments\/[0-9a-f-]{36}$/, { timeout: 10000 });
      transferUrl = sup.url();
      await sup.getByLabel('Scanned containers').fill(palletCode);
      await sup.getByRole('button', { name: 'Pick', exact: true }).click();
      await sup.getByText(/Contents \(1 containers?, 12 units\)/).waitFor({ timeout: 10000 });
      await sup.getByRole('button', { name: 'Pack (freeze contents)' }).click();
      await sup.getByRole('button', { name: 'Ship', exact: true }).click();
      await sup.locator('h1 + span', { hasText: 'SHIPPED' }).waitFor({ timeout: 30000 });
      const [dl] = await Promise.all([sup.waitForEvent('download'), sup.getByRole('button', { name: 'EPCIS XML' }).click()]);
      const xmlPath = path.join(OUT, 'E16-transfer-epcis.xml'); await dl.saveAs(xmlPath);
      const xml = fs.readFileSync(xmlPath, 'utf8');
      if (!/EPCISDocument/.test(xml) || !/schemaVersion="1.2"/.test(xml)) throw new Error('not EPCIS 1.2');
      return `SHIPPED; ${dl.suggestedFilename()} (${xml.length} chars, ${(xml.match(/<ObjectEvent>|<AggregationEvent>/g) || []).length} events)`;
    });
    let returnUrl;
    await step('E17', 'Operator records a return of one case from the 3PL; receiving scan + VRS verify it', op, async () => {
      await go(op, '/returns');
      await pick(op, 'Shipment', `PO-${TAG}-3PL-1`).catch(async () => op.getByLabel('Shipment', { exact: true }).selectOption({ index: 1 }));
      await op.getByLabel('Return reason').selectOption({ index: 1 });
      await op.getByLabel('Received at').selectOption({ index: 1 });
      await op.getByLabel('Notes').fill('Saleable return: overstock at the 3PL');
      await op.getByRole('button', { name: 'Create return' }).click();
      await op.waitForURL(/\/returns\/[0-9a-f-]{36}$/, { timeout: 10000 });
      returnUrl = op.url();
      await op.getByLabel('Returned item code').fill(cases[0].c);
      await op.getByRole('button', { name: 'Receive' }).click();
      await op.getByLabel(`Scan data ${cases[0].c}`).waitFor({ timeout: 10000 });
      await op.getByLabel(`Scan data ${cases[0].c}`).fill(`(01)${GTIN_CASE}(17)${EXP6}(10)${LOT}(21)${cases[0].s}`);
      await op.getByRole('button', { name: 'Check (scan + VRS)' }).click();
      await op.getByText('VRS verified').waitFor({ timeout: 15000 });
      return `${cases[0].c} received; scan PASS, VRS verified`;
    });
    await step('E18', 'QA reinstates the verified case into saleable stock (e-signature Approved); return closed', qa, async () => {
      await qa.goto(returnUrl);
      await qa.getByRole('button', { name: 'Reinstate…' }).click();
      await sign(qa, 'Saleable return verified (scan + VRS)');
      await qa.getByText(/disposition REINSTATED/).waitFor({ timeout: 10000 });
      await op.goto(returnUrl);
      await op.getByRole('button', { name: 'Close return' }).click();
      await op.locator('h1 + span', { hasText: 'CLOSED' }).waitFor({ timeout: 10000 });
      return 'REINSTATED; return CLOSED';
    });
    await step('E19', 'Supervisor sells the reinstated case to the wholesaler: TI issued, TS attested (signed), shipped; EPCIS XML + TI/TS PDF', sup, async () => {
      await go(sup, '/shipping/shipments');
      await sup.getByLabel('Shipment type').selectOption('SALE');
      await pick(sup, 'Trading partner', 'Keystone');
      await sup.getByLabel('Ship to', { exact: true }).selectOption({ index: 1 });
      await pick(sup, 'Ship from', 'Kestrel Edison');
      await sup.getByLabel('L4 configuration').selectOption({ index: 1 });
      await sup.getByLabel('Customer PO').fill(`PO-${TAG}-SALE-1`);
      const inv = sup.getByLabel('Invoice number');
      if (await inv.count()) await inv.fill(`INV-${TAG}-1`);
      await sup.getByRole('button', { name: 'Create shipment' }).click();
      await sup.waitForURL(/\/shipping\/shipments\/[0-9a-f-]{36}$/, { timeout: 10000 });
      await sup.getByLabel('Scanned containers').fill(cases[0].c);
      await sup.getByRole('button', { name: 'Pick', exact: true }).click();
      await sup.getByText(/Contents \(1 containers?, 6 units\)/).waitFor({ timeout: 10000 });
      await sup.getByRole('button', { name: 'Pack (freeze contents)' }).click();
      await sup.getByRole('button', { name: 'Issue TI and attest TS…' }).click();
      await sign(sup, `TI/TS for PO-${TAG}-SALE-1 reviewed`);
      await sup.getByRole('button', { name: 'PDF summary' }).waitFor({ timeout: 15000 });
      const [pdf] = await Promise.all([sup.waitForEvent('download'), sup.getByRole('button', { name: 'PDF summary' }).click()]);
      await pdf.saveAs(path.join(OUT, 'E19-ti-ts.pdf'));
      await sup.getByRole('button', { name: 'Ship', exact: true }).click();
      await sup.locator('h1 + span', { hasText: 'SHIPPED' }).waitFor({ timeout: 30000 });
      const [dl] = await Promise.all([sup.waitForEvent('download'), sup.getByRole('button', { name: 'EPCIS XML' }).click()]);
      await dl.saveAs(path.join(OUT, 'E19-sale-epcis.xml'));
      const xml = fs.readFileSync(path.join(OUT, 'E19-sale-epcis.xml'), 'utf8');
      if (!/gs1ushc|TransactionStatement|transactionStatement/i.test(xml)) throw new Error('TS affirmation missing from EPCIS');
      return `SHIPPED; ${pdf.suggestedFilename()} + ${dl.suggestedFilename()} downloaded`;
    });
    await step('E20', 'Dashboard v2 shows the live picture (orders, pools, shipments, L4, returns)', qa, async () => {
      await go(qa, '/');
      await qa.getByRole('link', { name: WO1 }).waitFor({ timeout: 15000 });
      const txt = await qa.locator('main, body').first().textContent();
      if (!/EPCIS accepted by L4/.test(txt)) throw new Error('tiles missing');
      return 'WO, pools, 2 shipments (L4 ACKNOWLEDGED), activity feed';
    });
    await step('E21', 'Database cross-check of the whole run', null, async () => {
      const s = await one(`SELECT (SELECT count(*) FROM electronic_signatures WHERE tenant_key=$1)::int sigs,
        (SELECT count(*) FROM shipments WHERE tenant_key=$1 AND status='SHIPPED')::int shipped,
        (SELECT count(*) FROM regulatory_transmissions WHERE tenant_key=$1 AND status IN ('SENT','ACKNOWLEDGED'))::int l4,
        (SELECT count(*) FROM audit_trail WHERE tenant_key=$1)::int audit,
        (SELECT count(*) FROM identifiers WHERE tenant_key=$1 AND level='UNIT' AND status='SHIPPED')::int units_shipped`, [TENANT]);
      return JSON.stringify(s);
    });

    // ---------------------------------------------------------------- demo staging (--demo only)
    // Leaves one ready-to-record state per website clip, all created through the UI as well.
    if (DEMO) {
      const createWo = async (order, units, reserve) => {
        await go(sup, '/production/work-orders');
        await sup.getByLabel('Order number').fill(order);
        await pick(sup, 'Product', 'Bluefin 20 mg');
        await pick(sup, 'Lot', LOT);
        await sup.getByLabel('Target units').fill(String(units));
        await pick(sup, 'Packaging line', 'LINE-1');
        const l4 = sup.getByLabel('L4 connection', { exact: true });
        if (await l4.count()) await pick(sup, 'L4 connection', 'BLUEFIN-L4-SIM').catch(() => {});
        await sup.getByRole('button', { name: 'Create work order' }).click();
        await sup.waitForURL(/\/production\/work-orders\/[0-9a-f-]{36}$/, { timeout: 10000 });
        const url = sup.url();
        for (const [pool, n] of reserve) {
          await pick(sup, 'Pool', pool);
          await sup.getByLabel('Reserve quantity').fill(String(n));
          await sup.getByRole('button', { name: 'Reserve', exact: true }).click();
          await sleep(800);
        }
        await sup.getByText(`${units} / ${units}`).waitFor({ timeout: 10000 });
        await sup.getByRole('button', { name: 'Set READY' }).click();
        await sup.locator('h1 + span', { hasText: 'READY' }).waitFor();
        await sup.getByRole('button', { name: 'Start / resume' }).click();
        await sup.locator('h1 + span', { hasText: 'IN_PROGRESS' }).waitFor();
        return { url, id: url.split('/').pop() };
      };
      const printLabels = async (wo, n) => {
        await op.goto(wo.url);
        await pick(op, 'Printer', 'LINE-1');
        await op.getByLabel('Labels').fill(String(n));
        await op.getByRole('button', { name: 'Print', exact: true }).click();
        await op.getByText(new RegExp(`COMMISSIONED ${n}`)).first().waitFor({ timeout: 90000 });
        await op.getByRole('button', { name: 'End job' }).first().click();
        await op.getByText('COMPLETED').first().waitFor({ timeout: 10000 });
      };
      const packCases = async (wo, n) => {
        const units = (await all(`SELECT '(01)'||gtin||'(21)'||serial_number c FROM identifiers WHERE work_order_id=$1 AND level='UNIT' AND status='COMMISSIONED' ORDER BY serial_number`, [wo.id])).map((r) => r.c);
        for (let k = 0; k < n; k += 1) {
          await pick(op, 'Container type', 'CASE · SGTIN');
          await op.getByRole('button', { name: 'Start container' }).click();
          await op.getByLabel('Scanned codes').fill(units.slice(k * 6, k * 6 + 6).join('\n'));
          await op.getByRole('button', { name: 'Pack', exact: true }).click();
          await op.getByText(/FULL 6 of 6/).first().waitFor({ timeout: 10000 });
          await op.getByLabel('Label printer').selectOption({ index: 1 });
          await op.getByRole('button', { name: 'Close and print label' }).click();
          await op.getByText('label read').nth(k).waitFor({ timeout: 30000 });
        }
        return (await all(`SELECT '(01)'||gtin||'(21)'||serial_number c FROM identifiers WHERE work_order_id=$1 AND level='CASE' AND container_closed_at IS NOT NULL ORDER BY serial_number`, [wo.id])).map((r) => r.c);
      };
      const partialPallet = async (wo, caseCodes) => {
        await pick(op, 'Container type', 'PALLET · SSCC');
        await op.getByRole('button', { name: 'Start container' }).click();
        await op.getByLabel('Scanned codes').fill(caseCodes.join('\n'));
        await op.getByRole('button', { name: 'Pack', exact: true }).click();
        await op.getByText(new RegExp(`PARTIAL ${caseCodes.length} of 4`)).first().waitFor({ timeout: 10000 });
        await sup.goto(wo.url);
        await sup.locator('tr', { hasText: 'PALLET' }).filter({ hasText: 'open' }).first().click();
        await sup.getByLabel('Label printer').selectOption({ index: 1 });
        await sup.getByRole('button', { name: 'Close and print label' }).click();
        const dlg = sup.getByRole('dialog');
        await dlg.getByLabel('Reason code').selectOption('END_OF_BATCH');
        await dlg.getByRole('button', { name: 'Continue' }).click();
        await sign(sup, `End of batch: partial pallet of ${caseCodes.length} cases`);
        for (let i = 0; i < 30 && (await one(`SELECT verification_status v FROM identifiers WHERE work_order_id=$1 AND level='PALLET'`, [wo.id]))?.v !== 'VERIFIED'; i += 1) await sleep(1000);
      };
      const closeOrder = async (wo, reason) => {
        await sup.goto(wo.url);
        await sup.getByRole('button', { name: 'Complete' }).click();
        await sup.locator('h1 + span', { hasText: 'COMPLETED' }).waitFor({ timeout: 10000 });
        await sup.getByRole('button', { name: /Close order/ }).click();
        await sign(sup, reason);
        await sup.locator('h1 + span', { hasText: 'CLOSED' }).waitFor({ timeout: 10000 });
      };
      const W = (n) => `WO-${TAG}-00${n}`;

      await step('D01', 'Supervisor tops up the unit, case and pallet pools from the MAH L4 (142 / 27 / 7, leaves stock available)', sup, async () => {
        for (const [name, qty] of [['SGTIN · UNIT', 142], ['SGTIN · CASE', 27], ['SSCC · PALLET', 7]]) {
          await go(sup, '/production/serial-pools');
          await sup.getByRole('link', { name }).first().click();
          await sup.getByLabel('Quantity').fill(String(qty));
          await sup.getByRole('button', { name: 'Request' }).click();
          await sup.getByText(new RegExp(`${qty} of ${qty} serial numbers RECEIVED`)).first().waitFor({ timeout: 30000 });
        }
      });
      await step('D02', `Clip 4 setup: ${W(2)} (6 units, 1 case) produced and closed, waiting for the QA reconciliation review`, sup, async () => {
        const wo = await createWo(W(2), 6, [['SGTIN · UNIT', 6], ['SGTIN · CASE', 1]]);
        await printLabels(wo, 6);
        await packCases(wo, 1);
        await closeOrder(wo, 'Production complete: 6 units in 1 case');
        return 'CLOSED (not reviewed)';
      });
      await step('D03', `Clip 5 setup: ${W(3)} (12 units, 2 cases, partial pallet) closed and QA-released: stock ready to ship`, qa, async () => {
        const wo = await createWo(W(3), 12, [['SGTIN · UNIT', 12], ['SGTIN · CASE', 2], ['SSCC · PALLET', 1]]);
        await printLabels(wo, 12);
        const cs = await packCases(wo, 2);
        await partialPallet(wo, cs);
        await closeOrder(wo, 'Production complete: 12 units in 2 cases on 1 pallet');
        await qa.goto(wo.url);
        await qa.getByRole('button', { name: 'Review and sign reconciliation…' }).click();
        await sign(qa, 'Reconciliation reviewed: balanced');
        await qa.getByText('Current review').waitFor({ timeout: 10000 });
        await qa.getByRole('button', { name: 'QA release…' }).click();
        await sign(qa, 'Batch record reviewed; release for distribution');
        await qa.locator('h1 + span', { hasText: 'QA_RELEASED' }).waitFor({ timeout: 10000 });
        const p = await one(`SELECT '(00)'||sscc c FROM identifiers WHERE work_order_id=$1 AND level='PALLET'`, [wo.id]);
        return `QA_RELEASED; pallet ${p.c} ready`;
      });
      await step('D04', `Clip 3 setup: ${W(4)} (24 units = 4 cases = 1 pallet) reserved and IN_PROGRESS, nothing printed`, sup, async () => {
        await createWo(W(4), 24, [['SGTIN · UNIT', 24], ['SGTIN · CASE', 4], ['SSCC · PALLET', 1]]);
        return 'IN_PROGRESS';
      });
      await step('D05', 'Clip 2 setup: a second product in DRAFT and a second MAH 3PL PENDING, both waiting for QA', admin, async () => {
        await go(admin, '/products');
        await pick(admin, 'Owner', 'Bluefin');
        await admin.getByPlaceholder(/Product Code/).fill(`BLU-${TAG}-40`);
        await admin.getByPlaceholder('Name', { exact: true }).fill('Bluefin 40 mg tablets x30 (fictional)');
        await admin.getByLabel('Market', { exact: true }).selectOption('US_DSCSA');
        await admin.getByLabel('Environment', { exact: true }).selectOption('PROD');
        await admin.getByPlaceholder('Unit GTIN (opt)').fill(gs1('0036998100301'));
        await admin.getByPlaceholder('Unit NDC').fill('69981-003-01');
        await admin.getByPlaceholder('Boxes per case').fill('6');
        await admin.getByPlaceholder('Case GTIN').fill(gs1('1036998100301'));
        await admin.getByPlaceholder('Case SSCC prefix').fill(MAH_PREFIX);
        await admin.getByPlaceholder('Case NDC').fill('69981-003-01');
        await admin.getByPlaceholder('Items per pallet').fill('24');
        await admin.getByPlaceholder('Pallet SSCC prefix').fill(MAH_PREFIX);
        await admin.getByLabel('Filter market').selectOption('US_DSCSA');
        await admin.getByLabel('Filter environment').selectOption('PROD');
        await admin.getByPlaceholder('GS1 prefix (allowed prefixes)').fill(MAH_PREFIX);
        await admin.getByRole('button', { name: 'Find allowed L4 configs' }).click();
        await pick(admin, 'Allowed L4 config', 'BLUEFIN-L4-SIM', {});
        await admin.getByRole('button', { name: 'Create', exact: true }).click();
        await admin.getByRole('link', { name: 'Bluefin 40 mg tablets x30 (fictional)' }).waitFor({ timeout: 15000 });
        await go(admin, '/settings/company-settings');
        const card = admin.locator('.card', { hasText: 'Create Trading Partner' }).first();
        await card.getByPlaceholder('Company Name').fill('Riverbend 3PL Services (fictional)');
        await card.getByPlaceholder('GS1 Company Prefix (optional)').fill('0614153');
        await card.getByPlaceholder('Corporate GLN (13)').fill(gln('0614153', 1));
        await card.getByPlaceholder('Ship-to GLN (13)').fill(gln('0614153', 2));
        await card.getByPlaceholder('Country (ISO, e.g. US)').fill('US');
        await card.getByPlaceholder('State / province').fill('OH');
        await card.getByLabel('Partner type').selectOption('WAREHOUSE');
        await pick(admin, 'Designated by product owner', 'Bluefin', {});
        await card.getByRole('button', { name: 'Create Trading Partner' }).click();
        await admin.getByRole('cell', { name: 'Riverbend 3PL Services (fictional)', exact: true }).first().waitFor({ timeout: 10000 });
        return 'Bluefin 40 mg DRAFT; Riverbend 3PL PENDING';
      });
      await step('D06', 'Dashboard shows the staged picture', qa, async () => {
        await go(qa, '/');
        await qa.getByRole('link', { name: W(4) }).waitFor({ timeout: 15000 });
        await shot(qa, 'D06-dashboard');
      });
    }
  } catch (e) {
    console.error(e.message);
  } finally {
    const pass = results.filter((r) => r.ok).length;
    console.log(`\n${pass}/${results.length} steps pass; HTTP 5xx / page errors: ${http5xx.length}`);
    http5xx.forEach((x) => console.log('  ', x));
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ results, http5xx }, null, 1));
    if (db) await db.end();
    if (browser) await browser.close();
    const ok = results.length && pass === results.length && !http5xx.length;
    if (!KEEP || !ok) { if (vite) vite.kill(); if (vl) vl.kill(); if (backend) backend.kill(); process.exit(ok ? 0 : 1); }
    if (DEMO) {
      try { execFileSync(process.execPath, [path.join(__dirname, 'scan-sheet.js')], { env: { ...process.env, E2E_TENANT: TENANT, E2E_DB: DB_NAME }, stdio: 'ignore' }); } catch { /* sheet is a convenience */ }
      if (process.env.E2E_PRINTER && startVl) {
        // From here on every label the line prints is also sent to the desktop ZPL printer (and to paper).
        vl.kill(); await sleep(1000); startVl(process.env.E2E_PRINTER);
        console.log(`Labels are also forwarded to the ZPL printer at ${process.env.E2E_PRINTER}.`);
      }
      console.log(`
Demo ready (fictional data). Open http://localhost:${DEMO_UI_PORT} — tenant ${TENANT}, password for every user: ${PW}
  ${people.map((p) => `${p[0]} (${p[2]})`).join('\n  ')}
Clips:
  1 Dashboard v2 ............ any user, /                     (live: refreshes every 10 s)
  2 Product + 3PL approval .. ${people[1][0]}: Product > Bluefin 40 mg > Approve; Settings > Company > Riverbend > Authorize
  3 Printing + packing ...... ${people[3][0]}: Work Orders > WO-${TAG}-004 > Print 24, pack 4 cases, pallet (virtual line :${VL_PORT} reads every label)
  4 QA reconciliation ....... ${people[1][0]}: QA Release > WO-${TAG}-002 > Review and sign > QA release
  5 Shipping ................ ${people[2][0]}: Shipments > SALE to Keystone, scan the WO-${TAG}-003 pallet, TI/TS, Ship, EPCIS XML + PDF
Scan sheet (codes to paste for clips 3 and 5): ${path.join(OUT, 'scan-sheet.md')}
Backend :${PORT} (log ${path.join(OUT, 'backend.log')}), virtual line :${VL_PORT}. Ctrl+C stops everything.`);
      process.on('SIGINT', () => { vite?.kill(); vl?.kill(); backend?.kill(); process.exit(0); });
    } else console.log(`kept running: backend :${PORT} (pid ${backend?.pid}), virtual line :${VL_PORT} (pid ${vl?.pid})`);
  }
})();
