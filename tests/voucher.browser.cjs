const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

let browser;
before(async () => { browser = await chromium.launch({ headless: true, channel: 'chrome' }); });
after(async () => { await browser?.close(); });
const base = process.env.TEST_BASE_URL || 'http://localhost:7000';

async function fixture(viewport = { width: 393, height: 852 }, overrides = {}) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript(() => {
    if (!localStorage.getItem('hls-storage')) localStorage.setItem('hls-storage', JSON.stringify({ version: 0, state: {
      isAuthenticated: true, user: { id: '1', name: 'Test Benfek', email: 'test@example.com', role: 'benfek', isAuthenticated: true },
    } }));
    localStorage.setItem('accessToken', 'test-only');
    localStorage.setItem('refreshToken', 'test-only');
    localStorage.setItem('tokenExpiry', new Date(Date.now() + 3600000).toISOString());
  });
  const task = { id: 1, title: 'Follow HLS Nigeria', platform: 'TikTok', rewardKobo: 100000,
    endsAt: '2099-12-31T23:59:59Z', placesLeft: 42, isOpen: true, status: 'available', ...overrides };
  const summary = { approvedKobo: 200000, pendingKobo: 0 };
  const opens = [], submissions = [], errors = [], focusWarnings = [];
  let failSubmit = false;
  // Every API/provider URL is mocked. No money, messages, or database writes occur.
  await context.route('https://www.tiktok.com/**', route => route.fulfill({ body: 'Test channel' }));
  await context.route('**/api/v2/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    let data = {};
    if (path.endsWith('/voucher/summary')) data = summary;
    else if (path.endsWith('/voucher/tasks')) data = { items: [task] };
    else if (path.endsWith('/voucher/tasks/1/open')) {
      opens.push(req.method()); data = { destinationUrl: 'https://www.tiktok.com/@hls_nigeria' };
    } else if (path.endsWith('/voucher/tasks/1/submit')) {
      submissions.push({ payload: req.postDataJSON(), key: req.headers()['idempotency-key'] });
      if (failSubmit) return route.fulfill({ status: 503, json: { success: false } });
      task.status = 'pending_review'; task.handle = req.postDataJSON().handle;
      summary.pendingKobo = 100000;
    } else if (path.endsWith('/voucher/tasks/1')) data = task;
    await route.fulfill({ json: { success: true, data } });
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.text().includes('Blocked aria-hidden')) focusWarnings.push(message.text());
  });
  await page.goto(`${base}/benfek/voucher`);
  await page.getByRole('button', { name: /Follow HLS Nigeria/ }).click();
  const sheet = page.getByRole('dialog');
  await sheet.waitFor();
  const open = async () => {
    const popup = page.waitForEvent('popup');
    await sheet.getByRole('button', { name: 'Open TikTok', exact: true }).click();
    const channel = await popup; await channel.close();
    await sheet.getByText('Opened TikTok', { exact: true }).waitFor();
  };
  return { context, page, sheet, open, opens, submissions, summary, errors, focusWarnings,
    failSubmit: value => { failSubmit = value; } };
}

test('VCH-01 frontend contract: opening earns nothing and does not navigate', async () => {
  const f = await fixture();
  try {
    await f.open();
    assert.equal(f.opens.length, 1); assert.equal(f.submissions.length, 0);
    assert.equal(f.summary.approvedKobo, 200000); assert.equal(f.summary.pendingKobo, 0);
    assert.equal(new URL(f.page.url()).pathname, '/benfek/voucher');
  } finally { await f.context.close(); }
});

test('VCH-02 frontend contract: open, return, username, Done; pending in same sheet', async () => {
  for (const viewport of [{ width: 393, height: 852 }, { width: 1280, height: 900 }]) {
    const f = await fixture(viewport);
    try {
      await f.open();
      await f.sheet.getByLabel('Your TikTok username').fill('@amaka_o');
      await f.sheet.getByRole('button', { name: 'Done', exact: true }).click();
      await f.sheet.getByRole('button', { name: 'OK', exact: true }).waitFor();
      assert.equal(f.submissions.length, 1);
      assert.deepEqual(f.submissions[0].payload, { handle: '@amaka_o', confirmed: true });
      assert.ok(f.submissions[0].key);
      assert.ok((await f.sheet.innerText()).includes('Your voucher update will be done as soon as we confirm.'));
      assert.equal(await f.page.evaluate(() => localStorage.getItem('hls-voucher-task:1')), null);
      assert.equal(await f.sheet.getByRole('checkbox').count(), 0);
      assert.ok(await f.sheet.evaluate(el => el.scrollWidth <= el.clientWidth));
      await f.page.screenshot({ path: `${process.env.TEMP}/hls-voucher-pending-${viewport.width}.png` });
      await f.sheet.getByRole('button', { name: 'OK', exact: true }).click();
      await f.sheet.waitFor({ state: 'hidden' });
      assert.ok((await f.page.getByRole('button', { name: /Follow HLS Nigeria/ }).innerText()).includes('Pending'));
      assert.ok((await f.page.getByRole('region', { name: 'Voucher balance' }).innerText()).includes('1,000 pending'));
      assert.deepEqual(f.errors, []);
    } finally { await f.context.close(); }
  }
});

for (const [id, description] of [
  ['03', 'Approval credits once'], ['04', 'Rejection accounting'], ['05', 'Duplicate rewards blocked'],
  ['06', 'Concurrent capacity'], ['08', 'Pharmacy unlock eligibility'], ['09', 'Existing account linking'],
  ['10', 'Redemption and idempotency'], ['11', 'No cash-out'], ['12', 'Registration eligibility'],
]) test(`VCH-${id}: ${description}`, { skip: ['03', '04', '05', '06'].includes(id)
  ? 'Covered by real-database API integration tests, not this mocked browser suite.'
  : 'Pharmacy redemption and registration flows remain unimplemented; mocks cannot verify this rule.' }, () => {});

test('VCH-07 frontend contract: expired and fully claimed tasks cannot open or submit', async () => {
  for (const overrides of [{ endsAt: '2000-01-01T00:00:00Z' }, { placesLeft: 0 }]) {
    const f = await fixture(undefined, overrides);
    try {
      assert.ok(await f.sheet.getByRole('button', { name: 'Open TikTok', exact: true }).isDisabled());
      assert.ok(await f.sheet.getByRole('button', { name: 'Done', exact: true }).isDisabled());
      assert.equal(f.opens.length, 0); assert.equal(f.submissions.length, 0);
    } finally { await f.context.close(); }
  }
});

test('VCH-13: saved task reopens after background page is closed', async () => {
  const f = await fixture();
  try {
    await f.open();
    await f.sheet.getByLabel('Your TikTok username').fill('@saved_handle');
    await f.page.close();
    const page = await f.context.newPage();
    await page.goto(`${base}/benfek/voucher`);
    const sheet = page.getByRole('dialog');
    await sheet.getByText('Opened TikTok', { exact: true }).waitFor();
    assert.equal(await sheet.getByLabel('Your TikTok username').inputValue(), '@saved_handle');
    assert.ok(await sheet.getByRole('button', { name: 'Done', exact: true }).isEnabled());
    await sheet.getByRole('button', { name: 'Close task' }).click();
    assert.equal(await page.evaluate(() => localStorage.getItem('hls-voucher-task:1')), null);
    await page.reload(); assert.equal(await page.getByRole('dialog').count(), 0);
  } finally { await f.context.close(); }
});

test('VCH-14: Done requires both Open and a non-empty username', async () => {
  const f = await fixture();
  try {
    assert.ok(await f.sheet.getByRole('button', { name: 'Close task' }).evaluate(el => el === document.activeElement));
    const done = f.sheet.getByRole('button', { name: 'Done', exact: true });
    assert.ok(await done.isDisabled());
    await f.sheet.getByLabel('Your TikTok username').fill('@amaka_o');
    assert.ok(await done.isDisabled());
    await f.sheet.getByLabel('Your TikTok username').fill('');
    await f.open(); assert.ok(await done.isDisabled());
    await f.sheet.getByLabel('Your TikTok username').fill('   '); assert.ok(await done.isDisabled());
    await f.sheet.getByLabel('Your TikTok username').fill('@amaka_o'); assert.ok(await done.isEnabled());
    assert.equal(await f.sheet.getByRole('checkbox').count(), 0);
    assert.deepEqual(f.focusWarnings, []);
  } finally { await f.context.close(); }
});

test('Rejected tasks can resubmit; failed request retains its idempotency key', async () => {
  const f = await fixture(undefined, { status: 'rejected', rejectReason: 'Username not found' });
  try {
    await f.sheet.getByText('Username not found', { exact: true }).waitFor();
    await f.open(); await f.sheet.getByLabel('Your TikTok username').fill('@corrected');
    f.failSubmit(true);
    await f.sheet.getByRole('button', { name: 'Done', exact: true }).click();
    await f.sheet.getByRole('alert').waitFor();
    f.failSubmit(false);
    await f.sheet.getByRole('button', { name: 'Done', exact: true }).click();
    await f.sheet.getByRole('button', { name: 'OK', exact: true }).waitFor();
    assert.equal(f.submissions[0].key, f.submissions[1].key);
  } finally { await f.context.close(); }
});

test('Overlay keeps draft; short viewport keeps the input and Done reachable', async () => {
  const f = await fixture();
  try {
    await f.open(); await f.sheet.getByLabel('Your TikTok username').fill('@draft');
    await f.page.mouse.click(5, 10);
    await f.sheet.waitFor({ state: 'hidden' });
    assert.ok(await f.page.evaluate(() => localStorage.getItem('hls-voucher-task:1')));
    await f.page.getByRole('button', { name: /Follow HLS Nigeria/ }).click();
    assert.equal(await f.sheet.getByLabel('Your TikTok username').inputValue(), '@draft');
    await f.page.setViewportSize({ width: 393, height: 420 });
    await f.sheet.getByLabel('Your TikTok username').focus();
    await f.sheet.getByLabel('Your TikTok username').scrollIntoViewIfNeeded();
    const done = await f.sheet.getByRole('button', { name: 'Done', exact: true }).boundingBox();
    assert.ok(done.y >= 0 && done.y + done.height <= 420);
    assert.ok(await f.sheet.evaluate(el => el.scrollWidth <= el.clientWidth));
    await f.page.setViewportSize({ width: 393, height: 852 });
    await f.page.screenshot({ path: `${process.env.TEMP}/hls-voucher-sheet-mobile.png` });
  } finally { await f.context.close(); }
});

test('Removed task draft is cleared rather than preventing voucher loading', async () => {
  const f = await fixture();
  try {
    await f.sheet.getByRole('button', { name: 'Close task' }).click();
    await f.context.route('**/api/v2/voucher/tasks/999', route => route.fulfill({ status: 404, json: { success: false } }));
    await f.page.evaluate(() => localStorage.setItem('hls-voucher-task:1', JSON.stringify({
      taskId: 999, opened: true, handle: '@old_task', key: 'removed-task-key',
    })));
    const restored = f.page.waitForResponse(response => response.url().endsWith('/voucher/tasks/999'));
    await f.page.reload(); await restored;
    await f.page.waitForFunction(() => localStorage.getItem('hls-voucher-task:1') === null);
    assert.equal(await f.page.getByRole('dialog').count(), 0);
    assert.equal(await f.page.getByText('Could not restore your task. Try opening it again.').count(), 0);
    await f.page.getByRole('button', { name: /Follow HLS Nigeria/ }).waitFor();
  } finally { await f.context.close(); }
});
