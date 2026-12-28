/* Full headers + frame for script-type requests to '/'. */
import { chromium } from 'playwright';

const baseURL = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
const PIN = process.env.OWNER_PIN || '489586M';

const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();

const found = [];
page.on('request', (r) => {
  if (r.resourceType() === 'script' && (r.url() === baseURL + '/' || r.url() === baseURL)) {
    found.push({
      url: r.url(),
      headers: r.headers(),
      frameUrl: r.frame()?.url(),
      redirectedFrom: r.redirectedFrom()?.url() ?? null,
      timing: r.timing(),
    });
  }
});
page.on('response', async (r) => {
  const req = r.request();
  if (req.resourceType() === 'script' && (r.url() === baseURL + '/' || r.url() === baseURL)) {
    found.push({ event: 'response', status: r.status(), contentType: (await r.headers())['content-type'] });
  }
});

await page.goto(baseURL + '/login', { waitUntil: 'networkidle', timeout: 30000 });
await page.getByLabel('Master Access PIN').fill(PIN);
await page.getByRole('button', { name: 'Enter Cockpit' }).click();
await page.waitForURL((u) => !u.pathname.includes('login'), { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(6000);

console.log(JSON.stringify(found, null, 2));
await browser.close();
