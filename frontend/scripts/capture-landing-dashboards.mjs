import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';

const base = process.env.PARCEL_NEXUS_TEST_URL || 'http://127.0.0.1:5173';
const browser = await chromium.launch({ channel: 'chrome' });
const room = { id: 'demo-room-a', name: 'Parcel Room A', is_active: true };
const photoPath = '/uploads/parcels/1796964000000-11111111-1111-4111-8111-111111111111.jpg';
const parcels = ['J&T Express', 'Ninja Van', 'DHL'].map((courier, index) => ({
  parcel_id: `demo-parcel-${index + 1}`, tracking_number: `DEMO-${['JT', 'NV', 'DHL'][index]}-00${index + 1}`,
  courier_name: courier, status: 'PENDING_COLLECTION', parcel_room_name: room.name, parcel_room_id: room.id,
  unit_full_code: 'A-12-08', registered_at: '2026-12-08T06:42:00Z', created_at: '2026-12-08T06:42:00Z',
  parcel_photo_url: photoPath,
}));
const featurePreviews = [
  ['RESIDENT', '/notifications', 'notifications', '.notifications-page'],
  ['RESIDENT', '/parcel-collection', 'pickup', '.resident-collection-shell'],
  ['RESIDENT', '/parcel-collection', 'proof', '.resident-collection-shell'],
  ['RESIDENT', '/issues/new', 'issue', '.raise-dispute-page'],
  ['RESIDENT', '/dashboard', 'assistant', '.resident-chatbot-panel'],
  ['GUARD', '/parcels', 'verification', '.guard-collection-panel'],
  ['GUARD', '/parcel-lens', 'lens', '.parcel-trace-page'],
  ['GUARD', '/parcels', 'overdue', '.parcel-management-page'],
  ['ADMIN', '/settings', 'settings', '.settings-page'],
  ['ADMIN', '/accounts', 'accounts', '.accounts-page'],
  ['ADMIN', '/dashboard', 'reports', '.adm-content'],
  ['ADMIN', '/audit-logs', 'audit', '.audit-page'],
];
const demoNow = new Date('2026-12-11T06:15:00Z');
const expires = new Date(demoNow.getTime() + 120000).toISOString();
const notices = [
  ['PARCEL_ARRIVAL', '2 parcels ready for collection', 'Your parcels from J&T Express are ready to collect at Parcel Room A.', 12, false],
  ['DISPUTE_UPDATED', 'New reply on DEMO-ISS-001', 'Management replied to your missing parcel report.', 64, false],
  ['PARCEL_COLLECTED', 'Parcel collection confirmed', 'You collected your Ninja Van parcel from Parcel Room A.', 1440, true],
  ['PARCEL_OVERDUE', 'A parcel is awaiting collection', 'Your DHL parcel is still waiting at Parcel Room A.', 1540, true],
].map(([type, title, message, minutes, is_read], index) => ({
  notification_id: `demo-notice-${index}`, type, title, message, is_read,
  created_at: new Date(demoNow.getTime() - minutes * 60000).toISOString(),
}));
const collection = { collection_id: 'demo-collection', token: 'DEMO', expires_at: expires, parcels: parcels.slice(0, 1) };
const verification = { session_id: '11111111-1111-4111-8111-111111111111', guard_id: 'demo-guard', collection_id: collection.collection_id, unit_reference: 'A-12-08',
  expires_at: expires, status: 'AWAITING_VERIFICATION', parcels: collection.parcels.map(parcel => ({ ...parcel, barcode_status: 'PENDING', photo_present: false })) };

try {
  const requested = process.argv.slice(process.argv.indexOf('--features') + 1);
  const previews = process.argv.includes('--features') ? featurePreviews.filter(([, , feature]) => !requested.length || requested.includes(feature))
    .map(([role, route, feature, selector]) => [role, feature === 'assistant' ? 390 : feature === 'issue' ? 1400 : ['notifications', 'settings'].includes(feature) ? 1440 : 1024,
      feature === 'assistant' ? 844 : feature === 'issue' ? 1040 : ['notifications', 'settings'].includes(feature) ? 900 : 760, false, route, feature, selector])
    : process.argv.includes('--register') ? [['GUARD', 1440, 900, true]] : [['GUARD', 1280, 800], ['RESIDENT', 390, 844]];
  for (const [role, width, height, register, route, feature, selector] of previews) {
    const residenceName = register || feature ? 'Demo Condominium' : 'Demo Property';
    const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const user = { user_id: `demo-${role.toLowerCase()}`, role, status: 'ACTIVE', first_name: role === 'GUARD' ? 'Peter' : 'Aisyah', unit_full_code: 'A-12-08' };
    const issues = ['MISSING_PARCEL', 'INCORRECT_PARCEL_DETAILS', 'INCORRECT_COLLECTION_STATUS'].map((issueType, index) => ({
      dispute_id: `demo-issue-${index + 1}`, dispute_reference: `DEMO-ISS-00${index + 1}`,
      issue_type: issueType, status: 'IN_REVIEW_GUARD',
      created_at: '2026-12-11T05:03:00Z', queue_entered_at: '2026-12-11T05:03:00Z', latest_activity_at: '2026-12-11T05:03:00Z',
      evidence_count: 0, parcel: parcels[index], assigned_handler: { user_id: user.user_id, name: 'Peter', role },
    }));
    await context.addInitScript(({ user, collection, feature, verification }) => {
      const payload = btoa(JSON.stringify({ sub: user.user_id, role: user.role, exp: Math.floor(Date.now() / 1000) + 3600 }));
      localStorage.setItem('parcel_nexus_access_token', `preview.${payload}.fixture`);
      if (feature === 'pickup' || feature === 'proof') sessionStorage.setItem('parcel_nexus_resident_collection', JSON.stringify({ resident_id: user.user_id, collection }));
      if (feature === 'proof') sessionStorage.setItem('parcel_nexus_collection_verification', JSON.stringify({ ...verification, resident_id: user.user_id }));
    }, { user, collection, feature, verification });
    await context.route('**/socket.io/**', route => route.abort());
    await context.route(`**${photoPath}`, route => route.fulfill({
      path: fileURLToPath(new URL('../public/landing/demo-parcel-photo.jpg', import.meta.url)),
      contentType: 'image/jpeg',
    }));
    await context.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      const reply = json => route.fulfill({ json });
      if (path === '/api/auth/me') return reply({ user });
      if (path === '/api/condominium-information') return reply({ information: { name: residenceName, management_email: 'management@example.invalid' } });
      if (path === '/api/chatbot/availability') return reply({ enabled: feature === 'assistant' });
      if (path === '/api/issues/draft') return reply({ draft: null, version: 0 });
      if (path === '/api/issues/eligible-parcels') return reply({ parcels, pagination: { total_pages: 1 } });
      if (feature === 'issue' && path === '/api/resident/parcels/demo-parcel-1') return reply({ parcel: parcels[0] });
      if (path === '/api/condominium-information/settings') return reply({ information: { name: 'Demo Condominium', management_email: 'management@example.invalid', version: 1,
        updated_by: 'demo-admin', updated_by_name: 'Demo Admin', updated_at: demoNow.toISOString() } });
      if (path === '/api/notifications/unread-count') return reply({ unread_count: 2 });
      if (path === '/api/notifications') return reply({ notifications: notices, counts: { all: 4, unread: 2, parcels: 3, disputes: 1, security: 0 },
        pagination: { page: 1, total: notices.length, total_pages: 1, limit: 10 } });
      if (path === '/api/resident/collection-verifications/active') return reply({ verification_sessions: feature === 'proof' ? [{ ...verification, status: 'COMPLETED' }] : [] });
      if (path === '/api/guard/collection-verifications/active') return reply({ verification_sessions: feature === 'verification' ? [verification] : [] });
      if (path === `/api/collection-verifications/${verification.session_id}`) return reply({ verification_session: { ...verification, status: feature === 'proof' ? 'COMPLETED' : verification.status } });
      if (path === '/api/parcels') return reply({ data: parcels.map(parcel => ({ ...parcel, is_overdue: feature === 'overdue' })), pagination: { page: 1, total: 3, limit: 10 } });
      if (path === '/api/users') return reply({ users: [{ ...user, user_id: 'demo-account', role: 'RESIDENT', first_name: 'Aisyah', email: 'resident@example.invalid', full_unit_code: 'A-12-08' }], pagination: { page: 1, total: 1 } });
      if (path === '/api/audit-logs') return reply({ audit_logs: [{ audit_id: 'demo-audit', action: 'PARCEL_REGISTERED', created_at: demoNow.toISOString(), actor_name: 'Peter', actor_role: 'GUARD', metadata: { tracking_number: 'DEMO-JT-001' } }] });
      if (path === '/api/dashboard/admin/analytics') return reply({ rooms: [room],
        registration_trend: [8, 14, 11, 18, 13, 20, 16].map((registered, i) => ({ label: `${i + 3} Dec`, registered, collected: registered - 4 })),
        dispute_issues: [{ label: 'Missing Parcel', count: 4 }, { label: 'Wrong Parcel', count: 2 }] });
      if (path === '/api/dashboard/admin/operations') return reply({ rooms: [room], parcel_summary: { received_today: 18, collected_today: 11, awaiting_collection: 45, overdue: 3 },
        disputes: { unresolved_total: issues.length, action_items: issues }, as_of: demoNow.toISOString() });
      if (path === '/api/parcel-rooms/active') return reply({ parcel_rooms: [room] });
      if (path === '/api/couriers') return reply({ couriers: [{ courier_id: 'demo-jt', courier_name: 'J&T Express', courier_code: 'J&T', status: 'ACTIVE' }] });
      if (path === '/api/parcel-registration/draft') return reply({ draft: null, version: 0 });
      if (path === '/api/parcel-registration/parcel-check') return reply({ available: true });
      if (path === '/api/parcel-registration/photos') return reply({ parcel_photo_url: photoPath });
      if (path === '/api/units/search') return reply({ units: [{ unit_id: 'demo-unit', full_unit_code: 'A-12-08', resident_status: 'ACTIVE' }] });
      if (path === '/api/dashboard/guard') return reply({
        rooms: [room], parcel_summary: { received_today: 18, collected_today: 11, awaiting_collection: 45, overdue: 3 },
        summary: {}, disputes: { my_review: issues.length, open: 0, action_items: issues, action_pagination: { page: 1, total: issues.length, total_pages: 1, limit: 5 } },
        parcel_room_distribution: [{ parcel_room_name: room.name, count: 45 }], latest_logged_parcels: [],
      });
      if (path === '/api/resident/parcels/summary') return reply({
        unit: { unit_full_code: user.unit_full_code }, summary: { pending_collection: 3, overdue_parcels: 0, collected_parcels: 0 },
        parcel_rooms: [room], parcel_room_distribution: [{ parcel_room_name: room.name, count: 3 }],
      });
      if (path === '/api/resident/parcels') return reply({ items: parcels, pagination: { page: 1, total: 3, total_pages: 1, limit: 10 } });
      return reply({ items: [], unread_count: 0, verification_sessions: [] });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.clock.setFixedTime(demoNow);
    if (feature) {
      page.setDefaultTimeout(6000);
      await page.goto(base + route);
      if (feature === 'issue') {
        await page.locator('.issue-type-select button').first().click();
        await page.getByRole('option', { name: /Missing Parcel/ }).click();
        await page.getByPlaceholder('Search by tracking number or courier').fill('DEMO-JT-001');
        await page.getByRole('option', { name: 'DEMO-JT-001', exact: true }).click();
        await page.locator('.raise-dispute-form textarea').fill('I checked Parcel Room A but could not find this parcel.');
        await page.locator('.issue-selected-parcel img').evaluate(img => img.decode());
        await page.locator('.raise-dispute-page h1').scrollIntoViewIfNeeded();
        const bottom = await page.locator('.dispute-evidence-dropzone').evaluate(async dropzone => {
          document.activeElement?.blur();
          await document.fonts.ready;
          window.scrollTo({ top: 0, behavior: 'instant' });
          return Math.ceil(dropzone.getBoundingClientRect().top + window.scrollY + 66);
        });
        await page.screenshot({ path: fileURLToPath(new URL('../public/landing/issue-report-demo.jpg', import.meta.url)),
          fullPage: true, clip: { x: 0, y: 0, width, height: bottom }, quality: 90, animations: 'disabled' });
        await context.close();
        continue;
      }
      if (feature === 'assistant') {
        await page.getByRole('button', { name: 'Open Parcy' }).click();
        await page.locator('.chatbot-welcome-robot canvas[data-ready=true]').waitFor();
      }
      if (feature === 'verification') await page.locator('.guard-collection-dock button').filter({ hasText: 'A-12-08' }).first().click();
      if (feature === 'pickup') {
        await page.locator('.collection-qr-image').waitFor();
        await page.locator('.collection-qr-image').evaluate(img => {
          const modules = Array.from({ length: 441 }, (_, i) => {
            const x = i % 21, y = Math.floor(i / 21);
            return (x * 7 + y * 11 + x * y) % 13 < 6 ? `M${x + 2} ${y + 2}h1v1h-1Z` : '';
          }).join('');
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 25 25"><rect width="25" height="25" fill="white"/><path fill="#081d33" d="${modules}"/><rect x="3" y="10" width="19" height="5" rx="1" fill="#dbeafe"/><text x="12.5" y="13.6" text-anchor="middle" fill="#1d4ed8" font-family="sans-serif" font-size="3" font-weight="700">DEMO</text></svg>`;
          img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
          return img.decode();
        });
        await page.addStyleTag({ content: '.collection-test-code { display: none; }' });
      }
      if (feature === 'proof') await page.getByText(/Collection Confirmed/i).waitFor();
      const target = page.locator(selector).last();
      await target.waitFor();
      await page.waitForLoadState('networkidle');
      if (feature === 'settings') await page.getByRole('textbox', { name: /management email/i }).waitFor();
      if (feature === 'notifications') await page.getByText(notices[0].title, { exact: true }).waitFor();
      if (feature === 'reports') await page.getByRole('img', { name: 'Parcel volume trend' }).waitFor();
      await page.evaluate(() => document.fonts.ready);
      const path = fileURLToPath(new URL(`../public/landing/features/${feature}.jpg`, import.meta.url));
      if (['settings', 'notifications'].includes(feature)) {
        await page.screenshot({ path, quality: 90, animations: 'disabled' });
      } else if (feature === 'assistant') {
        const box = await target.locator('.chatbot-question-box').boundingBox();
        await page.screenshot({ path, clip: { x: 0, y: 0, width, height: Math.ceil(box.y + box.height + 16) },
          quality: 90, animations: 'disabled' });
      } else {
        await target.screenshot({ path, quality: 86, animations: 'disabled' });
      }
      console.log(feature);
      await context.close();
      continue;
    }
    if (register) {
      await page.goto(base + '/parcels/new');
      await page.getByRole('radio', { name: 'Parcel Room A' }).check();
      await page.getByRole('button', { name: 'Continue' }).click();
      await page.getByRole('button', { name: /Courier company/ }).click();
      await page.locator('.courier-option-button').filter({ hasText: 'J&T Express' }).click();
      await page.locator('#registration-delivery-contact').fill('12 345 6789');
      await page.getByRole('button', { name: 'Continue' }).click();
      await page.getByPlaceholder(/Search by unit number/).fill('A-12-08');
      await page.getByRole('button', { name: /^A-12-08/ }).click();
      await page.getByPlaceholder(/Scan or enter tracking number/).fill('DEMO-JT-001');
      await page.locator('input[type=file]').setInputFiles(fileURLToPath(new URL('../public/landing/demo-parcel-photo.jpg', import.meta.url)));
      await page.getByRole('button', { name: 'Add Parcel', exact: true }).click();
      await page.getByRole('heading', { name: '1 parcel added' }).waitFor();
      await page.evaluate(async () => {
        document.activeElement?.blur();
        await document.fonts.ready;
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
      await page.screenshot({ path: fileURLToPath(new URL('../public/landing/features/register.jpg', import.meta.url)), type: 'jpeg', quality: 90, animations: 'disabled' });
      await context.close();
      continue;
    }
    await page.goto(base + '/dashboard');
    await page.getByText(residenceName, { exact: true }).first().waitFor();
    await page.locator('.dashboard-greeting-copy').waitFor();
    if (role === 'GUARD') {
      await page.locator('.ops-parcel-metrics[aria-busy=false]').waitFor();
      await page.waitForFunction(() => document.querySelector('.guard-quick-action-art[data-ready=true]'));
      await page.locator('.guard-issues-panel tbody tr').first().waitFor();
    } else {
      await page.getByText(parcels[0].tracking_number, { exact: true }).first().waitFor();
      await page.getByAltText(`Parcel ${parcels[0].tracking_number}`, { exact: true }).first().evaluate(img => img.decode());
    }
    await page.evaluate(() => document.fonts.ready);
    const file = fileURLToPath(new URL(`../public/landing/${role.toLowerCase()}-dashboard.jpg`, import.meta.url));
    await page.screenshot({ path: file, type: 'jpeg', quality: 90, animations: 'disabled' });
    await context.close();
  }
} finally {
  await browser.close();
}
