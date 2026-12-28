/* Diagnostic: drives login → dashboard in clean Chromium and reports
 * console errors, failed requests, 4xx/5xx responses, and script MIME mismatches.
 * Usage: node scripts/diagnose.mjs [baseURL]   (default http://localhost:3000) */
import { chromium } from 'playwright';

const baseURL = process.argv[2] || 'http://localhost:3000';
const PIN = process.env.OWNER_PIN || '489586M';

const consoleMsgs = [];
const failedRequests = [];
const badResponses = [];
const mimeIssues = [];

function attach(page, label) {
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') {
      consoleMsgs.push({ page: label, type: msg.type(), text: msg.text().slice(0, 500) });
    }
  });
  page.on('pageerror', (err) => {
    consoleMsgs.push({ page: label, type: 'pageerror', text: String(err).slice(0, 500) });
  });
  page.on('requestfailed', (req) => {
    failedRequests.push({
      page: label,
      url: req.url().slice(0, 300),
      error: req.failure()?.errorText,
      resourceType: req.resourceType(),
    });
  });
  page.on('response', (res) => {
    const status = res.status();
    const req = res.request();
    const url = res.url();
    if (status >= 400) {
      badResponses.push({
        page: label,
        status,
        method: req.method(),
        url: url.slice(0, 300),
        contentType: res.headers()['content-type']?.slice(0, 120),
      });
    }
    // MIME check: a script/font/style resource answered with HTML/JSON
    const rt = req.resourceType();
    const ct = res.headers()['content-type'] || '';
    if (
      (rt === 'script' || rt === 'stylesheet' || rt === 'font') &&
      (ct.includes('text/html') || ct.includes('application/json')) &&
      status < 400
    ) {
      mimeIssues.push({ page: label, resourceType: rt, url: url.slice(0, 300), status, contentType: ct.slice(0, 120) });
    }
    if (rt === 'script' && status === 200 && !ct.includes('javascript') && !ct.includes('application/octet-stream')) {
      mimeIssues.push({ page: label, resourceType: rt, url: url.slice(0, 300), status, contentType: ct.slice(0, 120) });
    }
  });
}

const browser = await chromium.launch();
const context = await browser.newContext();

// Step 1: unauthenticated API probe (expected: 401 JSON)
const apiResp = await context.request.get(`${baseURL}/api/live/weather`);
const apiProbe = { status: apiResp.status(), contentType: (await apiResp.headers())['content-type'], body: (await apiResp.text()).slice(0, 200) };

// Step 2: unauthenticated page load (expected: redirect to /login)
const page1 = await context.newPage();
attach(page1, 'anon');
await page1.goto(baseURL + '/', { waitUntil: 'networkidle', timeout: 30000 }).catch((e) => consoleMsgs.push({ page: 'anon', type: 'goto-error', text: String(e) }));
const anonUrl = page1.url();

// Step 3: login
await page1.goto(baseURL + '/login', { waitUntil: 'networkidle', timeout: 30000 });
await page1.getByLabel('Master Access PIN').fill(PIN);
await page1.getByRole('button', { name: 'Enter Cockpit' }).click();
await page1.waitForURL((u) => !u.pathname.includes('login'), { timeout: 20000 }).catch(() => {});
await page1.waitForTimeout(6000); // let recommendation fetches + map load settle
const dashUrl = page1.url();

// Step 4: dashboard interactions — refresh button, arrivals drawer if present
const refresh = page1.getByRole('button', { name: /refresh/i }).first();
if (await refresh.count()) await refresh.click().catch(() => {});
await page1.waitForTimeout(4000);

const result = {
  baseURL,
  apiProbe,
  anonUrl,
  dashUrl,
  consoleErrorsAndWarnings: consoleMsgs,
  failedRequests,
  badResponses,
  mimeIssues,
};
console.log(JSON.stringify(result, null, 2));
await browser.close();
