/* MutationObserver: record any <script>/<link> node added to the DOM that references '/'. */
import { chromium } from 'playwright';

const baseURL = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
const PIN = process.env.OWNER_PIN || '489586M';

const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();

// Inject observer before any page script runs
await page.addInitScript(() => {
  window.__rootRefs = [];
  const record = (node) => {
    try {
      if (!(node instanceof Element)) return;
      const html = node.outerHTML?.slice(0, 400) || '';
      const tag = node.tagName?.toLowerCase();
      if ((tag === 'script' || tag === 'link' || tag === 'iframe') && /(?:src|href)="\/"?"/.test(html)) {
        window.__rootRefs.push({
          t: Date.now(),
          tag,
          html,
          stack: new Error('trace').stack?.split('\n').slice(1, 8).join('\n'),
        });
      }
      node.querySelectorAll?.('script,link,iframe').forEach((child) => record(child));
    } catch {}
  };
  const obs = new MutationObserver((muts) => {
    for (const m of muts) m.addedNodes.forEach(record);
  });
  obs.observe(document.documentElement || document, { childList: true, subtree: true });
});

const log = [];
page.on('request', (r) => {
  if (r.resourceType() === 'script' && r.url() === baseURL + '/') {
    log.push({ event: 'script-root-request', headers: r.headers() });
  }
});

await page.goto(baseURL + '/login', { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.getByLabel('Master Access PIN').fill(PIN);
await page.getByRole('button', { name: 'Enter Cockpit' }).click();
await page.waitForURL((u) => !u.pathname.includes('login'), { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(6000);

const rootRefs = await page.evaluate(() => window.__rootRefs || []);
console.log(JSON.stringify({ log, rootRefs }, null, 2));
await browser.close();
