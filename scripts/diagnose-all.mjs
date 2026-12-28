/* Log ALL requests (time-ordered) during login→dashboard to correlate the mystery '/'+Script request. */
import { chromium } from 'playwright';

const baseURL = (process.argv[2] || 'http://localhost:3001').replace(/\/$/, '');
const PIN = process.env.OWNER_PIN || '489586M';

const t0 = Date.now();
const log = [];
const mark = (label) => log.push({ dt: Date.now() - t0, mark: label });

const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
page.on('request', (r) => {
  log.push({
    dt: Date.now() - t0,
    type: r.resourceType(),
    method: r.method(),
    url: r.url().replace(baseURL, ''),
  });
});
page.on('console', (m) => {
  if (m.type() === 'error') log.push({ dt: Date.now() - t0, consoleError: m.text().slice(0, 300) });
});

mark('goto /login');
await page.goto(baseURL + '/login', { waitUntil: 'networkidle', timeout: 30000 });
mark('submit PIN');
await page.getByLabel('Master Access PIN').fill(PIN);
await page.getByRole('button', { name: 'Enter Cockpit' }).click();
await page.waitForURL((u) => !u.pathname.includes('login'), { timeout: 20000 }).catch(() => {});
mark('at dashboard');
await page.waitForTimeout(7000);
mark('done');

console.log(JSON.stringify(log, null, 1));
await browser.close();
