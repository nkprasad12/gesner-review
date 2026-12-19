// Run with Node and Playwright installed. All HTTP requests are intercepted.
const {chromium, devices} = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const origin = 'https://nkprasad12.github.io/gesner-review/';
const docs = process.env.PAGES_ROOT || path.resolve(__dirname, '../docs');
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
      if (!process.env.PAGES_ROOT && url === origin + 'packets/index.json') return route.fulfill({json: [{id: '2026-12-17a', count: 98}]});
      return route.fulfill({path: path.join(docs, url.slice(origin.length).split('?')[0] || 'index.html')});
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
  await page.fill('#expiry', '2020-01-01');
  await tap('dismiss');
  await expect('reminder', 'Check token expiry');
  await tap('settings');
  await page.fill('#expiry', '');
  await tap('dismiss');
  await page.tap('#pages a');
  await expect('position', 'Card 1 of 98');
  assert(await page.isDisabled('#finishReview'));
  await page.tap('button[value=false_alarm]');
  await tap('openColumn');
  await page.waitForFunction(() => document.getElementById('columnScan').naturalWidth > 0);
  await tap('closeColumn');
  await tap('draft');
  await expect('receipt', 'Draft saved');
  assert.match([...files.keys()][0], /\/drafts\/2026-12-17a-.*-draft-\d+.json$/);
  const next = page.getByRole('button', {name: 'Next', exact: true});
  assert(await next.isVisible());
  assert(await next.isEnabled());
  await next.tap();
  await expect('position', 'Card 2 of 98');
  await page.getByRole('button', {name: 'Skip', exact: true}).tap();
  await expect('position', 'Card 3 of 98');
  await tap('back');
  await expect('position', 'Card 2 of 98');
  await page.reload();
  await expect('position', 'Card 2 of 98');
  await page.waitForFunction(() => document.getElementById('scan').naturalWidth > 0);
  await page.locator('button[value=A]').first().tap();
  await shot('spans');
  await page.locator('button[value=neither]').nth(1).tap();
  await page.getByText('Start from B').filter({visible:true}).tap();
  await page.locator('textarea[aria-label="Corrected reading"]').nth(1).fill('μύζης');
  await page.locator('button[value=cant_tell]').last().tap();
  await expect('preview', 'μύζης');
  await expect('position', '2 answered');
  await tap('jump');
  await expect('position', 'Card 3 of 98');
  await tap('openColumn');
  await page.waitForFunction(() => document.getElementById('columnScan').src.endsWith('v3c0737.jpg') && document.getElementById('columnScan').naturalWidth > 0);
  await shot('column');
  await tap('closeColumn');
  const packet = require(path.join(docs, 'packets/2026-12-17a/packet.json'));
  await page.evaluate(({storage_key, cards}) => {
    const state = JSON.parse(localStorage.getItem(storage_key));
    for (const card of cards.slice(2)) {
      for (const part of card.segments || [card]) state[part.id] = {choice:part.allowed[0]};
    }
    localStorage.setItem(storage_key, JSON.stringify(state));
  }, packet);
  await page.reload();
  await expect('position', '98 answered');
  await tap('finishReview');
  await expect('position', '98 cards reviewed');
  for (const [state, reason] of [['401', '401'], ['offline', 'Network error']]) {
    mode = state;
    await tap('submit');
    await expect('receipt', reason);
    assert(await page.isEnabled('#download'));
  }
  await shot('failure');
  const [download] = await Promise.all([page.waitForEvent('download'), tap('download')]);
  const file = fs.readFileSync(await download.path());
  assert.equal(JSON.parse(file).answers.length, 110);
  assert.equal(JSON.parse(file).answers[2].corrected_text, 'μύζης');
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
  console.log('Pixel 5: Next, Skip, Back, settings, draft, reload, 401, offline, fallback, commit, 409/422 retries, collision and forget passed');
}

(async () => {
  const browser = await chromium.launch({executablePath: chromium.executablePath()});
  try { await test(browser); } finally { await browser.close(); }
})();
