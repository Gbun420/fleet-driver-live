/* Focused: find what initiates script-type requests to '/' (MIME mismatch). */
import { chromium } from 'playwright';

const baseURL = process.argv[2] || 'http://localhost:3000';
const PIN = process.env.OWNER_PIN || '489586M';

const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send('Network.enable');

const interesting = [];
const allScripts = [];
const onReq = (e) => {
  if (e.type === 'Script') allScripts.push(e.request.url.slice(0, 200));
  const isScript = e.type === 'Script';
  const isRoot = e.request.url === baseURL + '/' || e.request.url === baseURL;
  if (isScript && isRoot) {
    interesting.push({
      url: e.request.url,
      type: e.type,
      initiator: e.initiator
        ? { type: e.initiator.type, stack: e.initiator.stack?.callFrames?.slice(0, 6) }
        : null,
      documentURL: e.initiator?.documentURL,
      loaderId: e.loaderId,
      timestamp: e.timestamp,
    });
  }
};
cdp.on('Network.requestWillBeSent', onReq);

await page.goto(baseURL + '/login', { waitUntil: 'networkidle', timeout: 30000 });
await page.getByLabel('Master Access PIN').fill(PIN);
await page.getByRole('button', { name: 'Enter Cockpit' }).click();
await page.waitForURL((u) => !u.pathname.includes('login'), { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(6000);

console.log(JSON.stringify({ interesting, allScriptsSample: [...new Set(allScripts)].slice(0, 40) }, null, 2));
await browser.close();
