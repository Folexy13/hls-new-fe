const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.TEST_BASE_URL || 'http://localhost:7000';

test('sign-in and homepage 500s reach the browser console without credentials or database metadata', async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const context = await browser.newContext(), entries = [];
    await context.route('**/api/v2/**', route => route.fulfill({ status: 500, json: {
      message: 'Something went wrong on our side. Please try again shortly.',
      diagnostic: { version: 1, component: 'database', reason: 'DATABASE_DNS_UNRESOLVED', prismaCode: 'P2010',
        host: 'PRIVATE_DATABASE', password: 'PRIVATE_PASSWORD', sql: 'PRIVATE_QUERY' },
    } }));
    const page = await context.newPage();
    page.on('console', message => {
      if (message.text().startsWith('[HLS API]')) entries.push(Promise.all(message.args().map(arg => arg.jsonValue())));
    });
    await page.goto(`${base}/auth/signin`);
    await page.evaluate(async () => {
      const { apiClient } = await import('/src/config/axios.ts');
      await apiClient.post('/api/v2/auth/login', { email: 'PRIVATE_EMAIL', password: 'PRIVATE_PASSWORD' },
        { headers: { Authorization: 'Bearer PRIVATE_TOKEN' } }).catch(() => {});
      await apiClient.get('/api/v2/content/public/articles').catch(() => {});
      await apiClient.get('/api/v2/supplements/all', { params: { limit: 5 } }).catch(() => {});
    });
    const logs = await Promise.all(entries);
    for (const operation of ['sign-in', 'public-articles', 'public-products']) {
      const entry = logs.find(log => log[1].operation === operation);
      assert.ok(entry, operation); assert.equal(entry[1].httpStatus, 500);
      assert.equal(entry[1].diagnostic.reason, 'DATABASE_DNS_UNRESOLVED');
    }
    assert.doesNotMatch(JSON.stringify(logs), /PRIVATE_|Authorization/);
  } finally { await browser.close(); }
});
