const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:7001';
const TOKEN = 'test-only-token';

const outside = ['https://evil.example/collect', '//evil.example/x', '/\\evil.example', 'javascript:alert(1)', `${base}@evil.example/`, 'data:text/html,x', `${base}//evil.example/x`, `${base}/auth/signin`];

async function main() {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  // Every address outside the local server is answered here, so nothing can leave the machine.
  const open = async (role, signedIn) => {
    const context = await browser.newContext();
    const visited = [];
    context.on('request', (request) => visited.push(request.url()));
    await context.route((url) => url.origin !== new URL(base).origin || url.pathname.startsWith('/api/'), (route) => route.fulfill({
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      json: { success: true, data: route.request().url().endsWith('/auth/login')
        ? { user: { id: 1, email: 'u@example.com', firstName: 'A', lastName: 'B', role }, tokens: { accessToken: TOKEN, refreshToken: TOKEN } } : {} },
    }));
    if (signedIn) await context.addInitScript(([r, token]) => {
      localStorage.setItem('hls-storage', JSON.stringify({ version: 0, state: { isAuthenticated: true, user: { id: '1', name: 'T', email: 'u@example.com', role: r, isAuthenticated: true } } }));
      localStorage.setItem('accessToken', token); localStorage.setItem('refreshToken', token);
      localStorage.setItem('tokenExpiry', new Date(Date.now() + 3600000).toISOString());
    }, [role, TOKEN]);
    return { page: await context.newPage(), context, visited };
  };
  const check = async (role, signedIn, callback, expectedPath) => {
    const { page, context, visited } = await open(role, signedIn);
    await page.goto(`${base}/auth/signin?callback=${encodeURIComponent(callback)}`, { waitUntil: 'commit' });
    if (!signedIn) {
      await page.locator('#email').fill('u@example.com');
      await page.locator('#password').fill('x');
      await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    }
    await page.waitForURL((url) => url.pathname + url.search === expectedPath, { timeout: 20000, waitUntil: 'commit' });
    await page.waitForTimeout(500);
    assert.equal(new URL(page.url()).origin, new URL(base).origin);
    assert.deepEqual(visited.filter((url) => url.includes(TOKEN) || new URL(url).hostname === 'evil.example'), []);
    await context.close();
    console.log(`PASS ${signedIn ? 'signed in' : 'signing in'} as ${role}: ${callback} -> ${expectedPath}`);
  };
  try {
    for (const callback of outside) await check('principal', true, callback, callback.endsWith('//evil.example/x') && callback.startsWith(base) ? '/evil.example/x' : '/principal');
    await check('principal', false, outside[0], '/principal');
    await check('researcher', true, `${base}/researcher`, '/researcher');
    await check('researcher', false, `${base}/researcher`, '/researcher');
    await check('researcher', true, '/researcher?tab=ai', '/researcher?tab=ai');
  } finally { await browser.close(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
