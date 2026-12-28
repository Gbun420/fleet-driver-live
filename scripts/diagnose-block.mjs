/* Block script-type requests to '/' + capture real headers via ExtraInfo. Materiality test. */
import { chromium } from 'playwright';

const baseURL = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
const PIN = process.env.OWNER_PIN || '489586M';

const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send('Network.enable');

const extraInfo = new Map();
const events = [];
cdp.on('Network.requestWillBeSent', (e) => {
  if (e.type === 'Script' && (e.request.url === baseURL + '/' || e.request.url === baseURL)) {
    events.push({ event: 'request', requestId: e.requestId, frameId: e.frameId, initiator: e.initiator?.type });
    extraInfo.set(e.requestId, null);
  }
});
cdp.on('Network.requestWillBeSentExtraInfo', (e) => {
  if (extraInfo.has(e.requestId)) {
    extraInfo.set(e.requestId, e.headers);
    events.push({ event: 'extraInfo', requestId: e.requestId, headers: e.headers });
  }
});

// Block it: does anything break or log an error?
await page.route(baseURL + '/', (route) => {
  const req = route.request();
  if (req.resourceType() === 'script') {
    events.push({ event: 'BLOCKED', url: req.url(), resourceType: req.resourceType() });
    return route.abort();
  }
  return route.continue();
});

const consoleErrors = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400));
});
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e).slice(0, 400)));

await page.goto(baseURL + '/login', { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.getByLabel('Master Access PIN').fill(PIN);
await page.getByRole('button', { name: 'Enter Cockpit' }).click();
await page.waitForURL((u) => !u.pathname.includes('login'), { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(7000);

// Functional check: dashboard core UI present?
const heroVisible = await page.getByText('Best Zone Now').isVisible().catch(() => false);
const rankedCount = await page.locator('[class*="ranked"], section').count().catch(() => 0);

console.log(JSON.stringify({ events, consoleErrors, heroVisible, url: page.url() }, null, 2));
await browser.close();
