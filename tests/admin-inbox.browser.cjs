const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const os = require('node:os');
const path = require('node:path');
const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:7001';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/V1sAAAAASUVORK5CYII=', 'base64');
const attachmentId = 'd4599770-09e0-4e45-9c5a-291659f804b4';
const timestamp = () => new Date().toISOString();

async function authenticate(context, role = 'admin') {
  await context.addInitScript(role => {
    localStorage.setItem('hls-storage', JSON.stringify({ version: 0, state: { isAuthenticated: true,
      user: { id: '1', role, name: 'Test Admin', email: 'admin@example.com', isAuthenticated: true } } }));
    localStorage.setItem('accessToken', 'test-only'); localStorage.setItem('refreshToken', 'test-only');
    localStorage.setItem('tokenExpiry', new Date(Date.now() + 3600000).toISOString());
  }, role);
}

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    for (const width of [1280, 393]) {
      const context = await browser.newContext({ viewport: { width, height: 900 } }); await authenticate(context);
      await context.addInitScript(() => {
        Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) } });
        window.MediaRecorder = class {
          static isTypeSupported() { return true; }
          constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm'; }
          start() { this.state = 'recording'; }
          stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['recorded-audio'], { type: this.mimeType }) }); this.onstop?.(); }
        };
      });
      const conversation = { id: 1, waId: '2349000000000', customerName: 'Customer with a longer display name', status: 'open', version: 1,
        lastInboundAt: timestamp(), lastMessageAt: timestamp(), lastReadMessageId: 0, unreadCount: 2, windowOpen: true };
      const media = ['image', 'video', 'audio', 'document', 'sticker'].map((kind, index) => ({ id: index + 2, conversationId: 1, kind, direction: 'inbound', text: kind === 'image' ? 'My attachment' : null,
        source: 'customer', status: 'received', providerMessageId: `wamid.inbound-${index}`, occurredAt: timestamp(), payload: {},
        attachments: [{ id: `${attachmentId.slice(0, -1)}${index}`, filename: `${kind}-attachment.${kind === 'image' ? 'png' : kind === 'document' ? 'pdf' : 'file'}`, kind, mimeType: kind === 'image' ? 'image/png' : 'application/octet-stream', byteSize: 1200, status: 'ready' }] }));
      const messages = [{ id: 1, conversationId: 1, kind: 'text', direction: 'inbound', text: 'Hello HLS, can you check my order?', source: 'customer', status: 'received', providerMessageId: 'wamid.initial', occurredAt: timestamp(), payload: {}, attachments: [] }, ...media,
        { id: 7, conversationId: 1, kind: 'location', direction: 'inbound', source: 'customer', status: 'received', occurredAt: timestamp(), payload: { location: { latitude: 6.5, longitude: 3.3, name: 'Customer location' } }, attachments: [] },
        { id: 8, conversationId: 1, kind: 'contacts', direction: 'inbound', source: 'customer', status: 'received', occurredAt: timestamp(), payload: { contacts: [{ name: { formatted_name: 'Shared contact' }, phones: [{ phone: '+2349000000001' }], emails: [{ email: 'contact@example.com' }] }] }, attachments: [] },
        { id: 9, conversationId: 1, kind: 'text', direction: 'outbound', text: 'Submission awaiting confirmation', source: 'admin', status: 'uncertain', error: 'Provider acceptance is uncertain.', occurredAt: timestamp(), payload: {}, attachments: [] },
        { id: 10, conversationId: 1, kind: 'template', direction: 'outbound', text: 'hls_pack_available', source: 'automation', status: 'accepted', providerMessageId: 'wamid.auto', occurredAt: timestamp(), payload: { template: { name: 'hls_pack_available' } }, delivery: { status: 'delivered' }, attachments: [] },
      ];
      const sent = [], patches = [], uploads = [], accesses = []; let failedOnce = true;
      await context.route('**/api/v2/**', async route => {
        const request = route.request(), url = new URL(request.url()), pathname = url.pathname, method = request.method();
        let data = {};
        if (pathname.endsWith('/access') && pathname.includes('/admin/whatsapp') && !pathname.includes('/attachments/')) data = { allowed: true, storageConfigured: true };
        else if (pathname.endsWith('/admins')) data = { items: [{ id: 1, firstName: 'Test', lastName: 'Admin' }] };
        else if (pathname.endsWith('/templates')) data = { items: [{ name: 'hls_support_reply', language: 'en', body: 'Hello {{1}}. Open {{2}}.', bodyVariables: ['1', '2'], headerVariables: [], buttons: [], supported: true }] };
        else if (pathname.endsWith('/conversations') && method === 'GET') data = { items: [conversation], hasMore: false, page: 1, total: 1 };
        else if (pathname.endsWith('/conversations') && method === 'POST') { assert.equal(request.postDataJSON().consentConfirmed, true); data = { conversation }; }
        else if (pathname.endsWith('/conversations/1') && method === 'PATCH') {
          const body = request.postDataJSON(); patches.push(body); Object.assign(conversation, body, { version: conversation.version + 1 });
        }
        else if (pathname.endsWith('/conversations/1/messages') && method === 'GET') {
          data = { conversation, items: messages, hasMore: false };
        }
        else if (pathname.endsWith('/conversations/1/messages') && method === 'POST') {
          const body = request.postDataJSON();
          if (body.text === 'Test retry message' && failedOnce) { failedOnce = false; return route.fulfill({ status: 503, json: { success: false, message: 'Submission unavailable' } }); }
          sent.push(body); data = { message: { id: 100 + sent.length, status: 'queued' } };
        }
        else if (pathname.endsWith('/conversations/1/attachments') && method === 'POST') {
          const body = request.postDataBuffer().toString(); uploads.push(body);
          const voice = /name="recording"\r\n\r\ntrue/.test(body);
          data = { attachment: { id: attachmentId, filename: voice ? 'voice-note.ogg' : 'test-image.png', kind: voice ? 'audio' : 'image', mimeType: voice ? 'audio/ogg' : 'image/png', voice, status: 'ready', byteSize: 100 } };
        }
        else if (pathname.includes('/attachments/') && pathname.endsWith('/access')) { accesses.push(pathname); data = { url: `${base}/test-private-media/image.png`, expiresIn: 60 }; }
        else if (pathname.includes('/attachments/')) data = { attachment: { id: attachmentId, filename: 'test-image.png', kind: 'image', mimeType: 'image/png', status: 'ready' } };
        else if (pathname.endsWith('/messages/9/retry')) assert.equal(request.postDataJSON().confirmDuplicateRisk, true);
        await route.fulfill({ json: { success: true, data } });
      });
      await context.route('**/test-private-media/**', route => route.fulfill({ contentType: 'image/png', body: png }));
      const page = await context.newPage(); const errors = []; page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${base}/admin/inbox`);
      await page.getByRole('button', { name: /Customer with a longer display name/ }).click();
      await page.getByText('Hello HLS, can you check my order?', { exact: true }).waitFor();
      await page.getByText('Shared contact', { exact: true }).waitFor();
      await page.getByRole('link', { name: 'Customer location' }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Open attachment', exact: true }).count(), 5);
      await page.getByRole('button', { name: 'Reply to message 1', exact: true }).click();
      await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Thank you, we are checking.');
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      await page.getByText('Message queued', { exact: true }).first().waitFor();
      assert.equal(sent[0].replyToId, 1); assert.equal(sent[0].kind, 'text'); assert.ok(sent[0].requestId);
      await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Test retry message');
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      await page.getByText('Submission unavailable', { exact: true }).first().waitFor();
      assert.equal(await page.getByRole('textbox', { name: 'Message', exact: true }).inputValue(), 'Test retry message');
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('textarea[aria-label="Message"]')?.value === '');
      await page.getByRole('combobox', { name: 'Message type', exact: true }).selectOption('location');
      await page.getByLabel('Latitude', { exact: true }).fill('6.5'); await page.getByLabel('Longitude', { exact: true }).fill('3.3');
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('input[type=number]')?.value === '');
      assert.equal(sent.at(-1).kind, 'location');
      await page.getByRole('combobox', { name: 'Message type', exact: true }).selectOption('contacts');
      await page.getByLabel('Contact name', { exact: true }).fill('New Contact'); await page.getByLabel('Phone', { exact: true }).fill('+2349000000001');
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('input[type=tel]')?.value === ''); assert.equal(sent.at(-1).kind, 'contacts');
      await page.getByRole('combobox', { name: 'Message type', exact: true }).selectOption('text');
      await page.locator('input[type=file]').setInputFiles({ name: 'test-image.png', mimeType: 'image/png', buffer: png });
      await page.getByRole('textbox', { name: 'Caption for test-image.png', exact: true }).fill('A private image');
      await page.getByText('ready', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      await page.getByRole('textbox', { name: 'Caption for test-image.png', exact: true }).waitFor({ state: 'detached' });
      assert.equal(sent.at(-1).kind, 'image'); assert.equal(sent.at(-1).text, 'A private image'); assert.equal(sent.at(-1).attachmentId, attachmentId);
      assert.ok(uploads[0].includes('name="kind"')); assert.ok(uploads[0].includes('name="file"'));
      await page.getByRole('button', { name: 'Record voice note', exact: true }).click();
      await page.getByRole('button', { name: 'Stop recording', exact: true }).click();
      await page.getByText('voice-note.ogg', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      await page.getByText('voice-note.ogg', { exact: true }).waitFor({ state: 'detached' });
      assert.equal(sent.at(-1).kind, 'audio'); assert.ok(uploads[1].includes('name="recording"\r\n\r\ntrue'));
      page.once('dialog', dialog => dialog.accept()); await page.getByRole('button', { name: 'Retry send', exact: true }).click();
      await page.getByRole('combobox', { name: 'Assigned admin', exact: true }).selectOption('1');
      await page.waitForFunction(() => document.querySelector('select[aria-label="Assigned admin"]')?.value === '1'); assert.equal(patches[0].assignedToId, 1);
      await page.getByRole('button', { name: 'Resolve', exact: true }).click(); await page.getByRole('button', { name: 'Reopen', exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Send', exact: true }).isDisabled(), true);
      await page.getByRole('button', { name: 'Reopen', exact: true }).click(); await page.getByRole('button', { name: 'Resolve', exact: true }).waitFor();
      conversation.lastInboundAt = new Date(Date.now() - 25 * 3600000).toISOString(); conversation.windowOpen = false;
      await page.getByRole('button', { name: 'Refresh conversation', exact: true }).click();
      await page.getByText('Template required', { exact: true }).waitFor(); assert.equal(await page.getByRole('button', { name: 'Send', exact: true }).isDisabled(), true);
      await page.getByRole('combobox', { name: 'Message type', exact: true }).selectOption('template');
      await page.getByRole('combobox', { name: 'Approved template', exact: true }).selectOption('hls_support_reply:en');
      await page.getByLabel('Variable 1', { exact: true }).fill('Delivery enquiry'); await page.getByLabel('Variable 2', { exact: true }).fill('https://hlsnigeria.com/support?tab=history');
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('input')?.value !== undefined);
      await page.getByText('Message queued', { exact: true }).first().waitFor();
      assert.equal(sent.at(-1).kind, 'template'); assert.deepEqual(sent.at(-1).template.bodyValues, ['Delivery enquiry', 'https://hlsnigeria.com/support?tab=history']);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const screenshot = path.join(os.tmpdir(), `hls-admin-inbox-${width}.png`); await page.screenshot({ path: screenshot, fullPage: true });
      assert.deepEqual(errors, []); console.log(`PASS ${width}px admin inbox: text, quote, retry, image caption, voice recording, contacts, location, assignment, resolution, template window. Screenshot: ${screenshot}`);
      await context.close();
    }
    for (const role of ['principal', 'pharmacy', 'researcher', 'wholesaler', 'benfek']) {
      const context = await browser.newContext(); await authenticate(context, role);
      await context.route('**/api/v2/**', route => route.fulfill({ json: { success: true, data: { supplements: [], notifications: [], items: [] } } }));
      const page = await context.newPage(); await page.goto(`${base}/admin/inbox`); await page.waitForURL(url => !url.pathname.startsWith('/admin'));
      assert.equal(await page.getByRole('heading', { name: 'WhatsApp Inbox', exact: true }).count(), 0);
      await context.close(); console.log(`PASS ${role} cannot enter the admin inbox`);
    }
    for (const persisted of [false, true]) {
      const loginContext = await browser.newContext();
      if (persisted) await authenticate(loginContext);
      let externalRequests = 0;
      await loginContext.route('https://callback.example.invalid/**', route => { externalRequests++; return route.abort(); });
      await loginContext.route('**/api/v2/**', route => {
        const pathname = new URL(route.request().url()).pathname;
        const data = pathname.endsWith('/auth/login')
          ? { user: { id: 1, firstName: 'Test', lastName: 'Admin', email: 'admin@example.com', role: 'admin' }, tokens: { accessToken: 'test-only', refreshToken: 'test-only' } }
          : pathname.endsWith('/access') ? { allowed: true, storageConfigured: true } : { items: [] };
        return route.fulfill({ json: { success: true, data } });
      });
      const loginPage = await loginContext.newPage();
      await loginPage.goto(`${base}/auth/signin?callback=${encodeURIComponent('https://callback.example.invalid/')}`);
      if (!persisted) {
        await loginPage.getByLabel('Email', { exact: true }).fill('admin@example.com');
        await loginPage.getByLabel('Password', { exact: true }).fill('test-only-password');
        await loginPage.getByRole('button', { name: 'Sign In', exact: true }).click();
      }
      await loginPage.waitForURL('**/admin/inbox');
      await loginPage.getByRole('heading', { name: 'WhatsApp Inbox', exact: true, level: 1 }).waitFor();
      assert.equal(externalRequests, 0);
      await loginContext.close(); console.log(`PASS ${persisted ? 'persisted' : 'fresh'} admin sign-in opens inbox without forwarding credentials`);
    }
    const failureContext = await browser.newContext(); await authenticate(failureContext);
    let listRequests = 0;
    await failureContext.route('**/api/v2/**', route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname.endsWith('/conversations')) {
        listRequests++;
        return route.fulfill({ status: 503, json: { success: false,
          message: 'WhatsApp messaging is unavailable. Set WHATSAPP_PROVIDER to meta on this backend.', error: { code: 'WHATSAPP_PROVIDER_INVALID' } } });
      }
      return route.fulfill({ json: { success: true, data: pathname.endsWith('/access') ? { allowed: true, storageConfigured: true } : { items: [] } } });
    });
    const failurePage = await failureContext.newPage(); const browserOutput = [];
    failurePage.on('console', message => { if (message.type() === 'log') browserOutput.push(message.text()); });
    await failurePage.clock.install(); await failurePage.goto(`${base}/admin/inbox`);
    await failurePage.getByText(/Set WHATSAPP_PROVIDER to meta/).waitFor(); assert.equal(listRequests, 1);
    await failurePage.clock.runFor(10000); assert.equal(listRequests, 1);
    await failurePage.clock.runFor(21000); await failurePage.waitForTimeout(100); assert.equal(listRequests, 2);
    await failurePage.getByRole('button', { name: 'Refresh inbox', exact: true }).click();
    await failurePage.waitForTimeout(100); assert.equal(listRequests, 3);
    assert.ok(!browserOutput.some(message => /Setting tokens|test-only|User logged in/.test(message)));
    await failureContext.close(); console.log('PASS configuration failures are actionable, backed off and manually refreshable without token logging');

    const context = await browser.newContext(); await authenticate(context);
    await context.route('**/api/v2/**', route => route.fulfill({ status: 403, json: { success: false, message: 'Admin access required' } }));
    const page = await context.newPage(); await page.goto(`${base}/admin/inbox`); await page.getByRole('heading', { name: 'Admin inbox unavailable', exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Send', exact: true }).count(), 0); await context.close(); console.log('PASS server-denied admin session exposes no inbox data');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
