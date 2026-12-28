/* Fetch authenticated dashboard HTML and report any script/link pointing at '/'. */
import { chromium } from 'playwright';

const baseURL = (process.argv[2] || 'http://localhost:3001').replace(/\/$/, '');
const PIN = process.env.OWNER_PIN || '489586M';

const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();

await page.goto(baseURL + '/login', { waitUntil: 'domcontentloaded' });
await page.getByLabel('Master Access PIN').fill(PIN);
await page.getByRole('button', { name: 'Enter Cockpit' }).click();
await page.waitForURL((u) => !u.pathname.includes('login'), { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(3000);

const html = await page.content();
const scriptSrcs = [...html.matchAll(/<script[^>]*src="([^"]*)"/g)].map((m) => m[1]);
const rootRefs = [...html.matchAll(/(?:src|href)="\/"/g)].map((m) => m[0]);
const linkHrefs = [...html.matchAll(/<link[^>]*href="([^"]*)"[^>]*>/g)].map((m) => m[0]);

console.log(JSON.stringify({ url: page.url(), scriptSrcs, rootRefs, links: linkHrefs }, null, 2));
await browser.close();
