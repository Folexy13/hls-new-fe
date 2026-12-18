const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
let browser;
before(async () => { browser = await chromium.launch({ headless: true, channel: 'chrome' }); });
after(async () => { await browser?.close(); });
const base = process.env.TEST_BASE_URL || 'http://localhost:7000';
function data(start, end) {
  return { generatedAt: new Date().toISOString(), range: { start, end, previousStart: '2026-10-15', timezone: 'Africa/Lagos', days: 30 },
    totals: { benfeks: { total: 1840, added: 210, previous: 180 }, principals: { total: 128, added: 8, previous: 5 },
      activeProducts: 1260, uploadedProducts: 1380, roles: [{ role: 'benfek', total: 1840, added: 210, previous: 180 }],
      productStatuses: [{ status: 'in_stock', count: 1260 }, { status: 'inactive', count: 120 }] },
    activity: { paidOrders: 286, previousPaidOrders: 200, grossSalesKobo: 428000000, previousGrossSalesKobo: 300000000,
      vouchersClaimed: 342, previousVouchersClaimed: 200 },
    growth: [{ day: start, newBenfeks: 45, newPrincipals: 1, benfeks: 1630, principals: 120 },
      { day: end, newBenfeks: 165, newPrincipals: 7, benfeks: 1840, principals: 128 }],
    social: ['Instagram', 'Facebook', 'TikTok', 'YouTube'].map((platform, i) => ({ platform, followers: i === 3 ? null : 1000 + i,
      change: i === 3 ? null : 10, observedOn: i === 3 ? null : end, source: 'Manual snapshot' })),
    activation: { registered: 210, assessed: 147, connected: 84, purchased: 42 },
    voucher: { approvedKobo: 68400000, netMovementKobo: 68400000, redeemedKobo: null, pending: 1, approvedFollows: 128, redemptionAvailable: false },
    definitions: ['Gross sales are not HLS revenue.', 'Voucher redemption is unavailable.'],
  };
}
async function fixture(width, role = 'admin') {
  const context = await browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true });
  await context.addInitScript(role => {
    localStorage.setItem('hls-storage', JSON.stringify({ version: 0, state: { isAuthenticated: true,
      user: { id: '1', name: 'HLS Admin', email: 'test@example.invalid', role, isAuthenticated: true } } }));
    localStorage.setItem('accessToken', 'test-only'); localStorage.setItem('refreshToken', 'test-only');
    localStorage.setItem('tokenExpiry', new Date(Date.now() + 3600000).toISOString());
  }, role);
  const calls = [], mutations = [], errors = [];
  let fail = false, saved = null, reviewed = false;
  await context.route('**/api/v2/**', async route => {
    const request = route.request(), url = new URL(request.url()); calls.push(url);
    if (url.pathname.endsWith('/admin/growth/export')) return route.fulfill({ contentType: 'text/csv',
      headers: { 'Content-Disposition': 'attachment; filename="report.csv"' }, body: 'Metric,Value\r\nBenfeks,1840' });
    if (url.pathname.endsWith('/admin/growth/social-snapshots')) {
      saved = request.postDataJSON(); mutations.push(saved); return route.fulfill({ status: 201, json: { success: true, data: saved } });
    }
    if (url.pathname.endsWith('/admin/growth')) {
      if (fail) return route.fulfill({ status: 503, json: { message: 'Growth temporarily unavailable' } });
      const response = data(url.searchParams.get('start'), url.searchParams.get('end'));
      if (saved) response.social[0].followers = saved.followers;
      return route.fulfill({ json: { success: true, data: response } });
    }
    if (url.pathname.endsWith('/admin/voucher/submissions')) return route.fulfill({ json: { success: true, data: { items: reviewed ? [] : [
      { id: 10, handle: '@example', task: { platform: 'Instagram', title: 'Follow HLS' }, user: { firstName: 'Test', lastName: 'Benfek' } },
    ] } } });
    if (/\/admin\/voucher\/submissions\/10\/(approve|reject)$/.test(url.pathname)) {
      mutations.push({ path: url.pathname, body: request.postDataJSON() }); reviewed = true;
    }
    await route.fulfill({ json: { success: true, data: {} } });
  });
  const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}/admin/growth`);
  if (role === 'admin') await page.getByRole('heading', { name: 'Growth overview', exact: true }).waitFor();
  const navigate = async label => {
    if (width < 768) await page.getByRole('button', { name: 'Toggle navigation' }).click();
    await page.getByRole('navigation', { name: 'Growth navigation', exact: true }).getByRole('button', { name: label, exact: true }).click();
  };
  return { context, page, calls, mutations, errors, navigate, fail: value => { fail = value; } };
}

for (const width of [393, 1280, 1536]) test(`${width}px: dashboard, charts, comparison, period filters and all views`, async () => {
  const f = await fixture(width);
  try {
    await f.page.getByText('1,840', { exact: true }).waitFor();
    assert.equal(await f.page.locator('.growth-metric').count(), 6);
    assert.equal(await f.page.locator('.recharts-line-curve').count(), 2);
    for (const path of await f.page.locator('.recharts-line-curve').all()) {
      assert.ok((await path.getAttribute('d')).length > 5); assert.ok((await path.boundingBox()).width > 0);
    }
    assert.ok((await f.page.locator('.growth-main').innerText()).includes('Unavailable'));
    assert.equal(await f.page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await f.page.screenshot({ path: `${process.env.TEMP}/hls-growth-${width}.png`, fullPage: true });
    await f.page.getByRole('switch', { name: 'Compare' }).uncheck();
    assert.equal(await f.page.locator('.growth-metric small').count(), 0);
    await f.page.getByRole('button', { name: 'New', exact: true }).click();
    assert.equal(await f.page.getByRole('button', { name: 'New', exact: true }).getAttribute('aria-pressed'), 'true');
    await f.page.getByRole('combobox', { name: 'Reporting period' }).selectOption('7');
    await f.page.getByText('1,840', { exact: true }).waitFor();
    const latest = f.calls.filter(url => url.pathname.endsWith('/admin/growth')).at(-1);
    assert.equal((Date.parse(latest.searchParams.get('end')) - Date.parse(latest.searchParams.get('start'))) / 86400000, 6);
    await f.navigate('Registrations'); await f.page.getByRole('heading', { name: 'Registered accounts' }).waitFor();
    await f.navigate('Products'); await f.page.getByRole('rowheader', { name: 'inactive', exact: true }).waitFor();
    await f.navigate('Channels'); await f.page.getByRole('button', { name: 'Add snapshot' }).waitFor();
    await f.navigate('Reports'); await f.page.getByRole('heading', { name: 'Metric definitions' }).waitFor();
    assert.deepEqual(f.errors, []);
  } finally { await f.context.close(); }
});
test('Social snapshot is submitted and refreshes actual data; voucher review reaches existing API', async () => {
  const f = await fixture(1280);
  try {
    await f.page.getByRole('button', { name: 'Add snapshot' }).click();
    await f.page.getByLabel('Followers', { exact: true }).fill('12345');
    await f.page.getByRole('button', { name: 'Save snapshot', exact: true }).click();
    await f.page.getByRole('cell', { name: '12,345', exact: true }).waitFor();
    assert.equal(f.mutations[0].followers, 12345); assert.equal(f.mutations[0].platform, 'Instagram');
    await f.navigate('Vouchers');
    await f.page.getByRole('heading', { name: 'Test Benfek', exact: true }).waitFor();
    assert.ok(await f.page.getByRole('button', { name: 'Reject', exact: true }).isDisabled());
    await f.page.getByRole('button', { name: 'Approve', exact: true }).click();
    await f.page.getByText('No submissions awaiting review', { exact: true }).waitFor();
    assert.ok(f.mutations.some(item => item.path?.endsWith('/10/approve')));
  } finally { await f.context.close(); }
});
test('Custom range, export, refresh and error recovery', async () => {
  const f = await fixture(1280);
  try {
    await f.page.getByText('1,840', { exact: true }).waitFor();
    await f.page.getByRole('combobox', { name: 'Reporting period' }).selectOption('custom');
    await f.page.getByLabel('From', { exact: true }).fill('2026-11-01');
    await f.page.getByLabel('To', { exact: true }).fill('2026-11-15');
    await f.page.getByRole('button', { name: 'Apply', exact: true }).click();
    await f.page.getByText('1,840', { exact: true }).waitFor();
    const downloaded = f.page.waitForEvent('download');
    await f.page.getByRole('button', { name: 'Export CSV', exact: true }).click();
    assert.match((await downloaded).suggestedFilename(), /hls-growth-2026-11-01-2026-11-15\.csv/);
    f.fail(true); await f.page.getByRole('button', { name: 'Refresh metrics' }).click();
    await f.page.getByRole('alert').waitFor();
    f.fail(false); await f.page.getByRole('button', { name: 'Try again', exact: true }).click();
    await f.page.getByText('1,840', { exact: true }).waitFor();
  } finally { await f.context.close(); }
});
test('Benfeks do not request administrator metrics', async () => {
  const f = await fixture(393, 'benfek');
  try {
    await f.page.waitForTimeout(400);
    assert.equal(f.calls.filter(url => url.pathname.includes('/admin/growth')).length, 0);
    assert.equal(await f.page.getByRole('heading', { name: 'Growth overview', exact: true }).count(), 0);
  } finally { await f.context.close(); }
});
