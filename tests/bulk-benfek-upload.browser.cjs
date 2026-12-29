const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:7001';
const HEAD = 'firstName,lastName,email,phone,age,gender,weight,height';

async function main() {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const run = async (label, { csv, name = 'benfeks.csv', consent = true, reply }, verify) => {
    const context = await browser.newContext();
    await context.addInitScript(() => {
      localStorage.setItem('hls-storage', JSON.stringify({ version: 0, state: { isAuthenticated: true, user: { id: '1', name: 'T', email: 'p@example.com', role: 'principal', isAuthenticated: true } } }));
      localStorage.setItem('accessToken', 'test-only'); localStorage.setItem('refreshToken', 'test-only');
      localStorage.setItem('tokenExpiry', new Date(Date.now() + 3600000).toISOString());
    });
    const sent = [];
    // All API calls are intercepted; this test cannot create real referrals.
    await context.route('**/api/v2/**', async (route) => {
      if (!route.request().url().includes('/quiz-code/create')) return route.fulfill({ json: { success: true, data: {} } });
      if (route.request().method() === 'OPTIONS') return route.fulfill({ headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      sent.push(route.request().postDataJSON());
      const r = reply ? reply(sent.length) : {};
      if (r.abort) return route.abort();
      return route.fulfill({ status: r.status ?? 201, headers: { 'access-control-allow-origin': '*' }, json: { success: !r.status, message: r.message, data: { emailDelivery: r.email ?? { sent: true, status: 'sent' } } } });
    });
    const page = await context.newPage();
    await page.goto(`${base}/principal/add-benfek`);
    await page.getByRole('tab', { name: 'Bulk Upload' }).click();
    await page.locator('#file-upload').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(csv) });
    if (consent) await page.getByRole('checkbox', { name: /every Benfek in this file has agreed/ }).check();
    await page.getByRole('button', { name: 'Upload and Process' }).click();
    const panel = page.getByRole('tabpanel');
    await panel.locator('[role=status], [role=alert]').first().waitFor();
    assert.equal(await page.getByText('Benfek Added Successfully').count(), 0);
    await verify({ sent, text: await panel.innerText() });
    await context.close();
    console.log(`PASS ${label}`);
  };
  try {
    await run('every row is sent, with quotes, BOM, CRLF and health details', {
      csv: `\uFEFF${HEAD},allergies,specialty\r\nAda,"Obi, Jr",ada@example.com,08000000001,30,Female,60,165,"Peanuts;Dust",x\r\n\r\nBen,Eze,ben@example.com,08000000002,41,M,80,180,,\r\n`,
    }, ({ sent, text }) => {
      assert.equal(sent.length, 2);
      assert.deepEqual(sent[0], { benfekName: 'Ada Obi, Jr', benfekEmail: 'ada@example.com', benfekPhone: '08000000001', benfekAge: '30', benfekGender: 'female', benfekWeight: '60', benfekHeight: '165', allergies: ['Peanuts', 'Dust'], hasCurrentCondition: false, notificationRemindersEnabled: false });
      assert.equal(sent[1].benfekGender, 'male');
      assert.match(text, /2 of 2 Benfeks added/);
      assert.match(text, /not used: specialty/);
    });
    await run('bad and refused rows are reported and the rest are saved', {
      csv: `${HEAD}\nAda,Obi,not-an-email,08000000001,30,female,60,165\nBen,Eze,ben@example.com,08000000002,41,male,80,180\nCy,Ojo,cy@example.com,08000000003,22,male,70,170\nDi,Ude,di@example.com,2.348E+12,22,female,70,170\nEd,Ike,ed@example.com,08000000005,22,,70,170\n`,
      reply: (n) => (n === 1 ? { status: 409, message: 'A quiz code already exists for this Benfek phone number.' } : { email: { sent: false, status: 'failed' } }),
    }, ({ sent, text }) => {
      assert.equal(sent.length, 2);
      for (const part of [/1 of 5 Benfeks added/, /Line 2: Ada Obi\s+Please enter a valid email/, /Line 3: Ben Eze\s+A quiz code already exists/, /Line 4: Cy Ojo\s+Added, but the email invitation was not sent/, /Line 5: Di Ude\s+The phone number was changed/, /Line 6: Ed Ike\s+Please select a gender/]) assert.match(text, part);
    });
    await run('no reply from the server is not reported as success and stops the upload', {
      csv: `${HEAD}\nBen,Eze,ben@example.com,08000000002,41,male,80,180\nCy,Ojo,cy@example.com,08000000003,22,male,70,170\n`, reply: () => ({ abort: true }),
    }, ({ sent, text }) => {
      assert.equal(sent.length, 1);
      assert.match(text, /0 of 2 Benfeks added/); assert.match(text, /No reply from the server/); assert.match(text, /Not sent because the upload stopped/);
    });
    const row = 'Ben,Eze,ben@example.com,08000000002,41,male,80,180\n';
    for (const [label, input, message] of [
      ['consent is required', { csv: `${HEAD}\n${row}`, consent: false }, /Confirm that you have permission/],
      ['missing columns are named', { csv: 'firstName,lastName,email,phone,age,gender\nA,B,c@d.com,1,2,male\n' }, /missing these columns: weight, height/],
      ['an empty file is refused', { csv: '' }, /file is empty/],
      ['a file with no rows is refused', { csv: `${HEAD}\n` }, /no Benfeks/],
      ['more than 200 rows are refused', { csv: `${HEAD}\n${row.repeat(201)}` }, /201 Benfeks/],
      ['an unclosed quote is refused', { csv: `${HEAD}\n"Ben,Eze` }, /unclosed quote/],
      ['other file types are refused', { csv: 'x', name: 'benfeks.xlsx' }, /Choose a CSV file/],
    ]) await run(label, input, ({ sent, text }) => { assert.equal(sent.length, 0); assert.match(text, message); });
    await run('semicolon files from Excel work', { csv: `${HEAD}\n${row}`.replace(/,/g, ';') }, ({ sent, text }) => { assert.equal(sent.length, 1); assert.match(text, /1 of 1 Benfeks added/); });
  } finally { await browser.close(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
