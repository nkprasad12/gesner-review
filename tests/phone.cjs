// Run with Node and Playwright installed. All HTTP requests are intercepted.
const {chromium, devices} = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const origin = 'https://nkprasad12.github.io/gesner-review/';
const api = 'https://api.github.com/repos/nkprasad12/gesner-review';
const token = 'dummy-test-input';
const sha = '0123456789abcdef'.repeat(2) + '01234567';

async function test(browser) {
  const page = await browser.newPage({...devices['Pixel 5']});
  page.setDefaultTimeout(5000);
  let mode = 'ok';
  const files = new Map();
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  page.on('console', msg => { if (msg.text().includes(token)) errors.push('token in console'); });
  await page.route('**/*', async route => {
    const req = route.request();
    const url = req.url();
    assert(!url.includes(token));
    if (url.startsWith(origin)) {
      assert(!req.headers().authorization);
      return route.fulfill({path: path.join(__dirname, '../docs', url.slice(origin.length) || 'index.html')});
    }
    assert(url.startsWith(api));
    const reply = (json, status = 200) => route.fulfill({json, status});
    assert.equal(req.headers().authorization, `Bearer ${token}`);
    if (mode === 'offline') return route.abort();
    if (mode === '401') return reply({}, 401);
    if (url === api) return reply({permissions: {push: mode !== 'readonly'}});
    if (url.startsWith(api + '/commits?')) return reply([{sha}]);
    const key = new URL(url).pathname;
    if (req.method() === 'PUT') {
      const body = req.postDataJSON();
      assert.equal(body.branch, 'main');
      assert(!('sha' in body));
      const text = Buffer.from(body.content, 'base64').toString();
      assert(!text.includes(token));
      const answer = JSON.parse(text);
      assert(key.includes('/' + answer.packet + '-' + answer.submission));
      if (files.has(key)) return reply({}, Number(mode));
      files.set(key, body.content);
      return reply({commit: {sha}}, 201);
    }
    return reply({content: files.get(key) + '\n', encoding: 'base64'});
  });
  const tap = sel => page.tap('#' + sel);
  const expect = (sel, match) => page.locator('#' + sel).filter({hasText: match}).waitFor();
  const shot = async name => {
    if (process.env.SCREENSHOTS) await page.screenshot({path: path.join(process.env.SCREENSHOTS, `${name}.png`)});
  };
  await page.goto(origin);
  await tap('settings');
  await page.fill('#token', token);
  mode = 'readonly';
  await tap('test');
  await expect('tokenStatus', 'not confirmed');
  mode = 'ok';
  await tap('test');
  await expect('tokenStatus', 'Token saved');
  assert.equal(await page.inputValue('#token'), '');
  await shot('settings');
  await tap('dismiss');
  await page.tap('button[value=A]');
  await tap('draft');
  await expect('receipt', 'Draft saved');
  assert.match([...files.keys()][0], /\/drafts\/demo-v1-.*-draft-\d+.json$/);
  await page.reload();
  await page.tap('button[value=B]');
  await tap('next');
  await expect('position', 'All cards reviewed');
  for (const [state, reason] of [['401', '401'], ['offline', 'Network error']]) {
    mode = state;
    await tap('submit');
    await expect('receipt', reason);
    assert(await page.isEnabled('#download'));
  }
  await shot('failure');
  const [download] = await Promise.all([page.waitForEvent('download'), tap('download')]);
  const file = fs.readFileSync(await download.path());
  assert.deepEqual(JSON.parse(file).answers.map(a => a.choice), ['A', 'B']);
  mode = 'ok';
  await tap('submit');
  await expect('receipt', 'Answers submitted');
  await shot('success');
  assert.equal(files.get(`/repos/nkprasad12/gesner-review/contents/inbox/${download.suggestedFilename()}`), file.toString('base64'));
  assert.equal(await page.getAttribute('#receipt a', 'href'), `https://github.com/nkprasad12/gesner-review/commit/${sha}`);
  for (mode of ['409', '422']) {
    await tap('submit');
    await expect('receipt', 'Commit');
    assert.equal(files.size, 2);
  }
  const existing = [...files.keys()][1];
  files.set(existing, 'e30=');
  await tap('submit');
  await expect('receipt', 'Commit');
  assert.equal(files.size, 3);
  assert.equal(files.get(existing), 'e30=');
  await tap('settings');
  await tap('forget');
  await tap('dismiss');
  await tap('submit');
  await expect('receipt', 'Set up a token');
  assert.deepEqual(errors, []);
  console.log('Pixel 5: settings, draft, reload, 401, offline, fallback, commit, 409/422 retries, collision and forget passed');
}

(async () => {
  const browser = await chromium.launch({executablePath: chromium.executablePath()});
  try { await test(browser); } finally { await browser.close(); }
})();
