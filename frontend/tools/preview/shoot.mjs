/** PREVIEW: full-page screenshots of a route at desktop (1440) and mobile (390) for comparison with Figma. */
import { chromium } from '/home/claude/.npm-global/lib/node_modules/playwright/index.mjs';
const [, , route = '/hy', name = 'home', theme = 'regular'] = process.argv;
await fetch(`http://localhost:5180/__theme?t=${theme}`);
const browser = await chromium.launch();
const errors = [];
for (const [w, tag] of [[1440, 'd'], [390, 'm']]) {
  const page = await browser.newPage({ viewport: { width: w, height: 900 } });
  page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`); });
  await page.goto(`http://localhost:5180${route}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `shots/${name}-${theme}-${tag}.png`, fullPage: true });
  await page.close();
}
await browser.close();
console.log(errors.length ? errors.join('\n') : 'no errors');
