/* Capture headers + response for every request to '/' to identify the script-type one. */
import { chromium } from 'playwright';

const baseURL = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
const PIN = process.env.OWNER_PIN || '489586M';

const events = [];
const mark = (label) => events.push({ t: Date.now(), event: label });

const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send('Network.enable');

const reqHeaders = new Map();
cdp.on('Network.requestWillBeSent', (e) => {
  if (e.request.url === baseURL + '/') {
    events.push({
      t: Date.now(),
      event: 'request',
      cdpType: e.type,
      initiatorType: e.initiator?.type,
      headers: Object.fromEntries(
        Object.entries(e.request.headers).filter(([k]) =>
          /^(sec-fetch|purpose|priority|accept|referer|purpose|x-nextjs)/i.test(k)
        )
      ),
    });
    reqHeaders.set(e.requestId, e.type);
  }
});
cdp.on('Network.responseReceived', (e) => {
  if (reqHeaders.has(e.requestId)) {
    events.push({
      t: Date.now(),
      event: 'response',
      cdpType: reqHeaders.get(e.requestId),
      status: e.response.status,
      contentType: e.response.headers['content-type'],
      mimeType: e.response.mimeType,
    });
  }
});

mark('goto /login');
await page.goto(baseURL + '/login', { waitUntil: 'networkidle', timeout: 30000 });
mark('fill+submit PIN');
await page.getByLabel('Master Access PIN').fill(PIN);
await page.getByRole('button', { name: 'Enter Cockpit' }).click();
await page.waitForURL((u) => !u.pathname.includes('login'), { timeout: 20000 }).catch(() => {});
mark('arrived at dashboard');
await page.waitForTimeout(6000);
mark('done');

console.log(JSON.stringify(events, null, 2));
await browser.close();
