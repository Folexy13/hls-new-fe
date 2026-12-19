const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:7010';
let browser;
before(async () => { browser = await chromium.launch({ headless: true, channel: 'chrome' }); });
after(async () => { await browser?.close(); });

async function fixture(handler) {
  const context = await browser.newContext();
  await context.route('**/api/v2/**', handler);
  const page = await context.newPage(), logs = [];
  page.on('console', message => {
    if (/^\[(WhatsApp|Growth)/.test(message.text())) logs.push(Promise.all(message.args().map(arg => arg.jsonValue())));
  });
  await page.goto(base);
  await page.evaluate(() => {
    localStorage.setItem('accessToken', 'ACCESS_SECRET');
    localStorage.setItem('refreshToken', 'REFRESH_SECRET');
  });
  return { context, page, logs };
}

test('saved attachment processing failures reach the console once without filenames or secret fields', async () => {
  const f = await fixture(route => route.fulfill({ json: { data: { attachment: {
    id: 'attachment-test', status: 'failed', filename: 'PRIVATE_FILENAME',
    error: 'Attachment processing failed. Diagnostic: ' + JSON.stringify({ stage: 'storage_upload', code: 'AccessDenied',
      httpStatus: 403, diagnosticVersion: 2, providerMessage: 'This upload setting was rejected. https://private.invalid/SECRET',
      headers: { Authorization: 'BEARER_SECRET' }, url: 'https://private.invalid/SECRET' }),
  } } } }));
  try {
    await f.page.evaluate(async () => {
      const { adminInboxService } = await import('/src/services/adminInboxService.ts');
      await adminInboxService.attachment('attachment-test');
      await adminInboxService.attachment('attachment-test');
    });
    const logs = await Promise.all(f.logs);
    assert.equal(logs.length, 1);
    assert.equal(logs[0][1].diagnostic.stage, 'storage_upload');
    assert.equal(logs[0][1].diagnostic.code, 'AccessDenied');
    assert.match(logs[0][1].diagnostic.providerMessage, /This upload setting was rejected/);
    assert.doesNotMatch(JSON.stringify(logs), /SECRET|PRIVATE_FILENAME|private\.invalid/);
  } finally { await f.context.close(); }
});

test('failed file uploads and Growth errors log safe backend diagnostics without error configs', async () => {
  const f = await fixture(route => route.fulfill({ status: 503, json: { message: 'Temporarily unavailable',
    diagnostic: { stage: 'storage_upload', code: 'AccessDenied', url: 'https://SECRET.invalid', accessToken: 'ACCESS_SECRET' } } }));
  try {
    await f.page.evaluate(async () => {
      const { adminInboxService } = await import('/src/services/adminInboxService.ts');
      const { growthService } = await import('/src/services/growthService.ts');
      await adminInboxService.upload(1, new File(['test'], 'PRIVATE_FILENAME.png', { type: 'image/png' }), 'image', false, () => {}, new AbortController().signal).catch(() => {});
      await growthService.overview('2026-12-01', '2026-12-19').catch(() => {});
    });
    const logs = await Promise.all(f.logs);
    assert.ok(logs.some(log => log[0] === '[WhatsApp inbox] Request failed' && log[1].operation === 'attachment'));
    assert.ok(logs.some(log => log[0] === '[Growth dashboard] Request failed' && log[1].httpStatus === 503));
    assert.doesNotMatch(JSON.stringify(logs), /SECRET|PRIVATE_FILENAME|Authorization/);
  } finally { await f.context.close(); }
});

for (const rejectedAfterRefresh of [false, true]) test(`Growth 401 refresh: ${rejectedAfterRefresh ? 'persistent rejection is diagnosed' : 'expired session recovers'}`, async () => {
  let requests = 0, refreshed = 0;
  const f = await fixture(route => {
    if (route.request().url().includes('/auth/refresh')) {
      refreshed++;
      return route.fulfill({ json: { data: { tokens: { accessToken: 'NEW_SECRET', refreshToken: 'NEW_REFRESH_SECRET' } } } });
    }
    if (!new URL(route.request().url()).pathname.endsWith('/admin/growth') || route.request().method() !== 'GET')
      return route.fulfill({ json: { data: {} } });
    requests++;
    return requests === 1 || rejectedAfterRefresh
      ? route.fulfill({ status: 401, json: { message: 'Invalid token' } })
      : route.fulfill({ json: { data: { recovered: true } } });
  });
  try {
    const result = await f.page.evaluate(async () => {
      const { growthService } = await import('/src/services/growthService.ts');
      return growthService.overview('2026-12-01', '2026-12-19').catch(() => null);
    });
    assert.equal(refreshed, 1); assert.equal(requests, 2);
    const logs = await Promise.all(f.logs);
    if (rejectedAfterRefresh) {
      assert.equal(result, null);
      assert.ok(logs.some(log => log[1].authenticationReason === 'TOKEN_REJECTED'
        && log[1].authentication.refreshSucceeded === true));
    } else { assert.equal(result.recovered, true); assert.equal(logs.length, 0); }
    assert.doesNotMatch(JSON.stringify(logs), /SECRET|Authorization/);
  } finally { await f.context.close(); }
});
