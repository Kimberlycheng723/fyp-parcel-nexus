// Responsive check: signs in as each role, opens that role's pages at common phone, tablet and
// laptop sizes, saves a screenshot of each, flags sideways scrolling and builds a contact sheet.
//
// Setup (once):  npm install --save-dev playwright --workspace frontend
//                npx playwright install chromium webkit
//
// Run (public pages only):
//   node frontend/scripts/responsive-check.mjs
//
// Run with signed-in pages: give an email and password for each role you want to check.
// Roles without both are skipped. Use test accounts, not real residents' accounts.
//   RESIDENT_EMAIL=... RESIDENT_PASSWORD=... \
//   GUARD_EMAIL=... GUARD_PASSWORD=... \
//   ADMIN_EMAIL=... ADMIN_PASSWORD=... \
//   SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD=... \
//   node frontend/scripts/responsive-check.mjs
//
// Options:
//   BASE_URL=http://localhost:5173   (use https://localhost:5173 if you run the HTTPS setup)
//   ROLES=public,resident,guard,admin,super_admin   (which groups to check)
//   PAGES=/dashboard,/issues                        (only these pages, for every role)
//   DEVICES="iPhone SE,iPad Air,Laptop 1440"        (only these devices)
//   BROWSER=webkit   MOTION=full
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const baseUrl = process.env.BASE_URL || 'http://localhost:5173';
const browserName = process.env.BROWSER === 'webkit' ? 'webkit' : 'chromium';
// Reduced motion freezes animations, so screenshots are the same every run.
const reducedMotion = process.env.MOTION === 'full' ? 'no-preference' : 'reduce';
const list = value => value ? value.split(',').map(item => item.trim()).filter(Boolean) : null;
const onlyPages = list(process.env.PAGES);
const onlyDevices = list(process.env.DEVICES)?.map(name => name.toLowerCase());
const onlyRoles = list(process.env.ROLES)?.map(name => name.toLowerCase());

// Pages each role can open, taken from the sidebar and App.jsx routes. /profile and personal
// /settings open as a dialog on the role's home page, so they are checked at that address.
const roles = [
  { key: 'public', label: 'Signed out', pages: ['/login', '/forgot-password', '/privacy', '/terms', '/help'] },
  { key: 'resident', label: 'Resident', env: 'RESIDENT', pages: ['/dashboard', '/issues', '/issues/new', '/parcel-collection', '/notifications', '/dashboard?account_settings=profile', '/help'] },
  { key: 'guard', label: 'Guard', env: 'GUARD', pages: ['/dashboard', '/parcels', '/parcels/new', '/parcel-lens', '/issues', '/audit-logs', '/verify-collection', '/notifications', '/dashboard?account_settings=profile', '/help'] },
  { key: 'admin', label: 'Admin', env: 'ADMIN', pages: ['/dashboard', '/parcels', '/parcel-lens', '/issues', '/accounts', '/audit-logs', '/parcel-rooms', '/settings', '/notifications', '/dashboard?account_settings=profile', '/help'] },
  { key: 'super_admin', label: 'Super Admin', env: 'SUPER_ADMIN', pages: ['/accounts', '/audit-logs', '/notifications', '/accounts?account_settings=profile', '/help'] }
].filter(role => !onlyRoles || onlyRoles.includes(role.key));

const devices = [
  { name: 'iPhone SE', width: 375, height: 667, mobile: true },
  { name: 'iPhone 15', width: 390, height: 844, mobile: true },
  { name: 'iPhone 15 Pro Max', width: 430, height: 932, mobile: true },
  { name: 'Pixel 7', width: 412, height: 915, mobile: true },
  { name: 'iPad mini', width: 768, height: 1024, mobile: true },
  { name: 'iPad Air', width: 820, height: 1180, mobile: true },
  { name: 'iPad Pro 13', width: 1024, height: 1366, mobile: true },
  { name: 'Laptop 1280', width: 1280, height: 800, mobile: false },
  { name: 'Laptop 1440', width: 1440, height: 900, mobile: false },
  { name: 'MacBook 1728', width: 1728, height: 1117, mobile: false }
].filter(device => !onlyDevices || onlyDevices.includes(device.name.toLowerCase()));

const here = path.dirname(fileURLToPath(import.meta.url));
const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const outDir = path.resolve(here, '..', 'responsive-screenshots', `${stamp}-${browserName}`);
const slug = value => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'home';
const escapeHtml = value => String(value).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Signs in once per role through the real login form and keeps the session (local storage and
// cookies), so every screen size reuses it instead of signing in again.
async function signIn(browser, role) {
  const email = process.env[`${role.env}_EMAIL`];
  const password = process.env[`${role.env}_PASSWORD`];
  if (!email || !password) return { skipped: `no ${role.env}_EMAIL and ${role.env}_PASSWORD given` };
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  const page = await context.newPage();
  try {
    await page.goto(new URL('/login', baseUrl).href, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.fill('#email', email);
    await page.fill('#password', password);
    // Tick "Remember me" so the session is kept in local storage, which the saved state includes.
    const remember = page.getByLabel(/remember me|keep me signed in/i);
    if (await remember.count()) await remember.first().check().catch(() => {});
    await page.click('button[type=submit]');
    await page.waitForURL(url => !url.pathname.startsWith('/login'), { timeout: 20000 });
    return { state: await context.storageState() };
  } catch (error) {
    const message = await page.locator('[role=alert], .auth-error, #email-error, #password-error').first().textContent({ timeout: 1000 }).catch(() => '');
    return { skipped: `sign-in failed${message ? ` (${message.trim()})` : ''}: ${error.message.split('\n')[0]}` };
  } finally {
    await context.close();
  }
}

async function checkPage(page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    const width = root.clientWidth;
    // Elements that stick out past the right edge cause sideways scrolling.
    const offenders = [...document.querySelectorAll('body *')].filter(node => {
      const box = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return box.width > 0 && box.right > width + 1 && style.position !== 'fixed' && style.visibility !== 'hidden';
    }).slice(0, 5).map(node => `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ''}${node.className && typeof node.className === 'string' ? `.${node.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`);
    // Buttons and links shorter than 32px are hard to tap. A checkbox counts its whole label,
    // and links inside a sentence are allowed to be text-sized.
    const smallTargets = [...document.querySelectorAll('button, a[href], input[type=checkbox]')].filter(node => {
      const target = node.matches('input') ? node.closest('label') || node : node;
      const box = target.getBoundingClientRect();
      const inSentence = node.matches('a') && node.closest('p, li') && node.parentElement.textContent.trim() !== node.textContent.trim();
      return box.width > 0 && box.height > 0 && box.height < 32 && !inSentence;
    }).length;
    // Table text that is squeezed or cut off. Tables clip their cells, so this never shows as
    // sideways scrolling: flag a cell, or text inside it, that needs over twice the space it has.
    const describe = node => `${node.tagName.toLowerCase()}${node.className && typeof node.className === 'string' ? `.${node.className.trim().split(/\s+/)[0]}` : ''}`;
    const squeezed = [...document.querySelectorAll('td, th')].filter(cell => {
      if (!cell.getClientRects().length || !cell.textContent.trim()) return false;
      if (cell.scrollWidth > 24 && cell.scrollWidth > Math.max(cell.clientWidth, 1) * 2) return true;
      return [...cell.querySelectorAll('*')].some(node => {
        const box = node.getBoundingClientRect();
        const ownText = [...node.childNodes].some(child => child.nodeType === 3 && child.textContent.trim());
        return ownText && node.scrollWidth > 8 && node.scrollWidth > box.width * 2;
      });
    }).slice(0, 3).map(cell => describe(cell.querySelector('[class]') || cell));
    return { sideways: root.scrollWidth > width + 1, scrollWidth: root.scrollWidth, width, offenders, smallTargets, squeezed };
  });
}

await mkdir(outDir, { recursive: true });
const browser = await (browserName === 'webkit' ? webkit : chromium).launch();
const results = [];
const skippedRoles = [];

try {
  for (const role of roles) {
    const pages = onlyPages ? role.pages.filter(page => onlyPages.includes(page)) : role.pages;
    if (!pages.length) continue;
    let storageState;
    if (role.env) {
      const login = await signIn(browser, role);
      if (login.skipped) {
        skippedRoles.push(`${role.label}: ${login.skipped}`);
        console.log(`– ${role.label} skipped: ${login.skipped}`);
        continue;
      }
      storageState = login.state;
      console.log(`\n${role.label}: signed in`);
    }
    for (const device of devices) {
      // Phones and tablets are checked upright and on their side; laptops only as they are.
      const orientations = device.mobile ? ['portrait', 'landscape'] : ['landscape'];
      for (const orientation of orientations) {
        const turned = device.mobile && orientation === 'landscape';
        const viewport = turned ? { width: device.height, height: device.width } : { width: device.width, height: device.height };
        const context = await browser.newContext({
          viewport,
          deviceScaleFactor: device.mobile ? 2 : 1,
          isMobile: device.mobile,
          hasTouch: device.mobile,
          reducedMotion,
          storageState,
          // The local HTTPS setup uses its own certificate, which browsers don't trust by default.
          ignoreHTTPSErrors: true
        });
        const page = await context.newPage();
        for (const pagePath of pages) {
          const file = `${role.key}--${slug(pagePath)}--${slug(device.name)}--${orientation}.png`;
          const result = { role: role.key, page: pagePath, device: device.name, orientation, viewport, file, problems: [], notes: [] };
          try {
            await page.goto(new URL(pagePath, baseUrl).href, { waitUntil: 'domcontentloaded', timeout: 30000 });
            // Pages that keep polling never go fully idle, so wait a few seconds at most.
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
            await page.evaluate(() => document.fonts?.ready);
            await page.waitForTimeout(800);
            const landed = new URL(page.url()).pathname;
            const requested = new URL(pagePath, baseUrl).pathname;
            // A redirect means the requested page was never checked, so it counts as a problem.
            if (landed !== requested) result.problems.push(landed.startsWith('/login') ? `Redirected to sign-in, so ${pagePath} was not checked` : `Opened ${landed} instead, so ${pagePath} was not checked`);
            const check = await checkPage(page);
            if (check.sideways) result.problems.push(`Sideways scrolling: page is ${check.scrollWidth}px wide in a ${check.width}px screen (${check.offenders.join(', ') || 'unknown element'})`);
            if (check.smallTargets) result.problems.push(`${check.smallTargets} tap target(s) under 32px tall`);
            if (check.squeezed.length) result.problems.push(`Table text squeezed or cut off (${check.squeezed.join(', ')})`);
            await page.screenshot({ path: path.join(outDir, file), fullPage: true });
          } catch (error) {
            result.problems.push(`Could not load: ${error.message.split('\n')[0]}`);
          }
          results.push(result);
          const extra = [...result.problems, ...result.notes];
          console.log(`${result.problems.length ? '⚠️ ' : '✓ '} ${role.label} ${pagePath} · ${device.name} · ${orientation}${extra.length ? ` — ${extra.join('; ')}` : ''}`);
        }
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}

const card = item => `<figure class="${item.problems.length ? 'warn' : ''}">
  <figcaption><strong>${escapeHtml(item.device)}</strong> · ${item.orientation} · ${item.viewport.width}×${item.viewport.height}
  ${item.problems.map(problem => `<span>${escapeHtml(problem)}</span>`).join('')}
  ${item.notes.map(note => `<em>${escapeHtml(note)}</em>`).join('')}</figcaption>
  <a href="${item.file}" target="_blank"><img src="${item.file}" alt="${escapeHtml(item.page)} on ${escapeHtml(item.device)}, ${item.orientation}" loading="lazy"></a>
</figure>`;
const groups = [...new Set(results.map(item => `${item.role} ${item.page}`))];
const sections = groups.map(group => {
  const items = results.filter(item => `${item.role} ${item.page}` === group);
  const label = roles.find(role => role.key === items[0].role).label;
  const warnings = items.filter(item => item.problems.length).length;
  return `<h2 id="${slug(group)}">${escapeHtml(label)} · ${escapeHtml(items[0].page)}${warnings ? ` <small>${warnings} with warnings</small>` : ''}</h2><div class="grid">${items.map(card).join('')}</div>`;
}).join('');
const contents = groups.map(group => {
  const [roleKey, pagePath] = group.split(' ');
  const warnings = results.filter(item => `${item.role} ${item.page}` === group && item.problems.length).length;
  return `<li><a href="#${slug(group)}">${escapeHtml(roles.find(role => role.key === roleKey).label)} · ${escapeHtml(pagePath)}</a>${warnings ? ` <small>(${warnings})</small>` : ''}</li>`;
}).join('');
const issues = results.filter(item => item.problems.length).length;
await writeFile(path.join(outDir, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Responsive check ${stamp}</title>
<style>body{font:14px system-ui;margin:24px;color:#1d2a4b}h1{margin:0 0 4px}h2{margin:32px 0 12px}h2 small,li small{color:#b1203a;font-weight:400}
ul.contents{columns:3 240px;padding-left:18px}.skipped{color:#6b7280}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:16px;align-items:start}
figure{margin:0;padding:10px;border:1px solid #d5dce9;border-radius:10px;background:#fff}figure.warn{border-color:#d9233e;background:#fff5f6}figcaption{margin-bottom:8px;line-height:1.4}
figcaption span{display:block;color:#b1203a;font-size:12px}figcaption em{display:block;color:#6b7280;font-size:12px}img{width:100%;max-height:420px;object-fit:contain;object-position:top;border:1px solid #eef1f6;border-radius:6px;background:#f6f8fc}</style>
<h1>Responsive check</h1><p>${escapeHtml(browserName)} · ${results.length} screenshots · ${issues} with warnings · motion: ${reducedMotion}</p>
${skippedRoles.length ? `<p class="skipped">Skipped: ${skippedRoles.map(escapeHtml).join(' · ')}</p>` : ''}
<ul class="contents">${contents}</ul>${sections}`);
await writeFile(path.join(outDir, 'results.json'), JSON.stringify({ skippedRoles, results }, null, 2));

console.log(`\n${results.length} screenshots, ${issues} with warnings.${skippedRoles.length ? `\nSkipped: ${skippedRoles.join(' · ')}` : ''}\nOpen: ${path.join(outDir, 'index.html')}`);
process.exitCode = issues ? 1 : 0;
