// SEC-01 - Content-Security-Policy smoke test. Opens the SPA behind the hardened
// proxy in Chromium, signs in as the bootstrap Manager and opens the 3D kitchen
// viewer (WebGL, textures, sounds); fails on any CSP violation, page error, or a
// 3D view that did not render.
//   node security/dast/csp-smoke.mjs <frontend dir with @playwright/test> <infra/.env>
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(process.argv[2] + '/');
const { chromium } = require('@playwright/test');
const env = Object.fromEntries(fs.readFileSync(process.argv[3], 'utf8').split('\n').filter(l => l.includes('=') && !l.startsWith('#')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const base = 'http://localhost:8080';
const browser = await chromium.launch();
const page = await browser.newPage();
const problems = [];
page.on('console', m => { if (/Content Security Policy|Refused to/i.test(m.text())) problems.push(`console: ${m.text()}`); });
page.on('pageerror', e => problems.push(`pageerror: ${e.message}`));
for (const p of ['/', '/order', '/login']) { await page.goto(base + p, { waitUntil: 'networkidle' }); console.log('ok', p, await page.title()); }
await page.fill('#login-email', env.BOOTSTRAP_MANAGER_EMAIL);
await page.fill('#login-password', env.BOOTSTRAP_MANAGER_PASSWORD);
await Promise.all([page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 15000 }), page.press('#login-password', 'Enter')]);
console.log('logged in, at', new URL(page.url()).pathname);
await page.goto(base + '/management/kitchen', { waitUntil: 'networkidle' });
try {
  await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 20000 });
  console.log('ok /management/kitchen: the 3D viewer rendered');
} catch {
  problems.push('the 3D kitchen viewer did not render a canvas');
}
await page.waitForTimeout(3000);
await browser.close();
console.log(problems.length ? 'CSP/ERRORS:\n' + problems.join('\n') : 'no CSP violations, no page errors');
process.exit(problems.length ? 1 : 0);
