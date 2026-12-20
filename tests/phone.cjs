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
  await expect('position', /^1\/98 /);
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
  await expect('position', /^2\/98 /);
  await page.getByRole('button', {name: 'Skip', exact: true}).tap();
  await expect('position', /^3\/98 /);
  await tap('back');
  await expect('position', /^2\/98 /);
  await page.reload();
  await expect('position', /^2\/98 /);
  await page.waitForFunction(() => document.getElementById('scan').naturalWidth > 0);
  await page.locator('button[value=A]').first().tap();
  await shot('spans');
  await page.locator('button[value=neither]').nth(1).tap();
  await page.getByText('Start from B').filter({visible:true}).tap();
  await page.locator('textarea[aria-label="Corrected reading"]').nth(1).fill('μύζης');
  await page.locator('button[value=cant_tell]').last().tap();
  await expect('preview', 'μύζης');
  await expect('position', '· 2 ✓');
  await tap('jump');
  await expect('position', /^3\/98 /);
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
  await expect('position', '· 98 ✓');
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

async function testDiffs(browser) {
  const page = await browser.newPage({...devices['Pixel 5']});
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  const has20b = fs.existsSync(path.join(docs, 'packets/2026-12-20b/packet.json'));
  const pkt20b = has20b ? JSON.parse(fs.readFileSync(path.join(docs, 'packets/2026-12-20b/packet.json'), 'utf8')) : null;
  await page.route('**/*', async route => {
    const url = route.request().url();
    if (!url.startsWith(origin)) return route.abort();
    const rel = url.slice(origin.length).split('?')[0] || 'index.html';
    if (rel === 'packets/index.json') {
      const list = [{id: '2026-12-17a', count: 98}];
      if (pkt20b) list.push({id: '2026-12-20b', count: pkt20b.cards.length});
      return route.fulfill({json: list});
    }
    return route.fulfill({path: path.join(docs, rel)});
  });
  await page.goto(origin);
  await page.waitForFunction(() => typeof diffViews === 'function');

  // Verify core diff engine invariants in real browser DOM.
  await page.evaluate(() => {
    const assertEq = (a, b, msg) => {
      if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
    };
    const chTexts = view => [...view.querySelectorAll('mark.ch')].map(n => n.textContent);
    const diffTexts = view => [...view.querySelectorAll('mark.diff')].map(n => n.textContent);

    // 1. Inner grapheme highlight including combining marks (NFD macron/breve).
    const c10 = diffViews([
      '<hw>PHILÓLOGIA</hw>, ae. f. [<gr>φιλολογία</gr>] <i>Amor literarum et librorum,</i>',
      '<hw>PHILOLŎGIA</hw>, ae. f. [<gr>φιλολογία</gr>] <i>Amor literarum et librorum,</i>',
    ]);
    assertEq(chTexts(c10.views[0]), ['Ó', 'O'], 'card10 A chars');
    assertEq(chTexts(c10.views[1]), ['O', 'Ŏ'], 'card10 B chars');
    assertEq(c10.compact, true, 'card10 elided');

    const comb = diffViews(['<hw>PLAVSTRILV\u0304CVS</hw>, a, um.', '<hw>PLAVSTRILV\u0306CVS</hw>, a, um.']);
    assertEq(chTexts(comb.views[0]), ['V\u0304'], 'combining macron grapheme');
    assertEq(chTexts(comb.views[1]), ['V\u0306'], 'combining breve grapheme');

    const c39 = diffViews([
      '<i>det, vt in</i> <gr>μιτρῴῳ</gr> <i>templo Matris deûm Athenis, quae a Phidia fabrefacta</i>',
      '<i>det, vt in</i> <gr>μητρῴῳ</gr> <i>templo Matris deûm Athenis, quae a Phidia fabrefacta</i>',
    ]);
    assertEq(chTexts(c39.views[0]), ['ι'], 'card39 A char');
    assertEq(chTexts(c39.views[1]), ['η'], 'card39 B char');

    // 2. Text diff + incidental punctuation-only italic shift: unchanged middle stays unhighlighted.
    const c32 = diffViews([
      'et caligas. <i>Iterum</i>, Et pedules, et quodcumque est vetustum red-',
      'et caligas. <i>Iterum,</i> Et pedules, et quodcunque est vetustum red-',
    ]);
    assertEq(diffTexts(c32.views[0]), ['quodcumque'], 'card32 A only word marked');
    assertEq(diffTexts(c32.views[1]), ['quodcunque'], 'card32 B only word marked');
    assertEq(chTexts(c32.views[0]), ['m'], 'card32 A char');
    assertEq(chTexts(c32.views[1]), ['n'], 'card32 B char');
    assertEq(c32.styleOnly, false, 'card32 not styleOnly');
    assertEq(c32.compact, true, 'card32 elided');

    // 3. Style-only punctuation italics (Card 63).
    const c63 = diffViews([
      '<i>certe melius quam</i> trahuntur) <i>h. e.</i> (<i>vt exponit Paullus Manutius</i>) <i>Non</i>',
      '<i>certe melius quam</i> trahuntur<i>) h. e. (vt exponit Paullus Manutius) Non</i>',
    ]);
    assertEq(c63.styleOnly, true, 'card63 styleOnly');
    assertEq(c63.compact, true, 'card63 elided');
    assertEq([...c63.views[0].querySelectorAll('.style-cue')].map(n => n.textContent), ['rom', 'rom', 'rom'], 'card63 A cues');
    assertEq([...c63.views[1].querySelectorAll('.style-cue')].map(n => n.textContent), ['ital', 'ital', 'ital'], 'card63 B cues');

    // 4. Style-only headword markup (Card 61#s2).
    const c61s2 = diffViews(['<hw type="alt">Elelisphacos</hw>,', 'Elelisphacos,']);
    assertEq(c61s2.styleOnly, true, 'card61#s2 styleOnly');
    assertEq([...c61s2.views[0].querySelectorAll('.style-cue')].map(n => n.textContent), ['alt hw'], 'card61#s2 A cue');
    assertEq([...c61s2.views[1].querySelectorAll('.style-cue')].map(n => n.textContent), ['plain'], 'card61#s2 B cue');

    // 5. <sic corr="..."> chip preserved for both text diff and style-only diff.
    const sicText = diffViews([
      'Quinctil. 7, 1, 43 Hic illi eloquentes — inuadent personas fauorabi-',
      'Quinctil. 7, 1, 43 Hic illi <sic corr="eloquentes">e!oquentes</sic> — inuadent personas fauorabi-',
    ]);
    assertEq([...sicText.views[1].querySelectorAll('.sic-note')].map(n => n.textContent), ['sic → eloquentes'], 'sic text chip');
    assertEq(chTexts(sicText.views[1]), ['!'], 'sic text inner char');

    const sicOnly = diffViews([
      'nihil immergi potest: sed omnia fluitanta Plin. 31, 2. ¶ 2',
      'nihil immergi potest: sed omnia <sic corr="fluitantia">fluitanta</sic> Plin. 31, 2. ¶ 2',
    ]);
    assertEq(sicOnly.styleOnly, true, 'sic-only styleOnly');
    assertEq([...sicOnly.views[1].querySelectorAll('.sic-note')].map(n => n.textContent), ['sic → fluitantia'], 'sic-only chip');

    // 6. Omitted and space markers.
    const sp = diffViews(['nitet;', 'nitet ;']);
    assertEq(diffTexts(sp.views[0]), ['(omitted)'], 'omitted marker');
    assertEq(diffTexts(sp.views[1]), ['␣'], 'space marker');

    // 7. Distant multi-hunk gap collapses middle words to "…".
    const two = diffViews([
      'alpha beta gamma delta epsilon zeta eta theta iota kappa',
      'alphe beta gamma delta epsilon zeta eta theta iota kappe',
    ]);
    assertEq(diffTexts(two.views[0]), ['alpha', 'kappa'], 'two hunks separate');
    assertEq([...two.views[0].querySelectorAll('.elide')].length, 1, 'middle gap elided');

    // 8. Three options handled cleanly.
    const tri = diffViews(['et quodcumque est', 'et quodcunque est', 'et quodcvnque est']);
    assertEq(chTexts(tri.views[0]), ['m'], '3-opt A');
    assertEq(chTexts(tri.views[1]), ['n'], '3-opt B');
    assertEq(chTexts(tri.views[2]), ['vn'], '3-opt C');
  });

  // If 2026-12-20b is present, also verify rendered cards 32, 61, 63 in the live UI.
  if (pkt20b) {
    const openCard = async num => {
      await page.evaluate(({storage_key, cards, targetIdx}) => {
        const state = {};
        for (const card of cards.slice(0, targetIdx)) {
          for (const part of card.segments || [card]) state[part.id] = {choice: part.allowed[0]};
        }
        localStorage.setItem(storage_key, JSON.stringify(state));
      }, {storage_key: pkt20b.storage_key, cards: pkt20b.cards, targetIdx: num - 1});
      await page.goto(`${origin}?page=2026-12-20b`);
      await page.locator('#position').filter({hasText: new RegExp(`^${num}/${pkt20b.cards.length}\\b`)}).waitFor();
    };
    await openCard(32);
    assert.equal(await page.locator('#choices button[value=A] mark.ch').textContent(), 'm');
    assert.equal(await page.locator('#choices button[value=B] mark.ch').textContent(), 'n');
    assert.equal(await page.locator('#choices .diff-note').count(), 0);
    assert(await page.locator('#choices details summary', {hasText: 'Full lines'}).isVisible());
    // Verify Start from B preserves exact raw markup.
    await page.locator('#choices button[value=neither]').tap();
    await page.getByText('Start from B').tap();
    assert.equal(await page.locator('textarea[aria-label="Corrected reading"]').inputValue(), pkt20b.cards[31].options.B);

    await openCard(61);
    assert.equal(await page.locator('#choices .diff-note').count(), 0);
    assert.equal(await page.locator('#choices section').nth(1).locator('button[value=A] .style-cue').textContent(), 'alt hw');
    assert.equal(await page.locator('#choices section').nth(1).locator('button[value=B] .style-cue').textContent(), 'plain');

    await openCard(63);
    assert.equal(await page.locator('#choices .diff-note').count(), 0);
    assert.deepEqual(await page.locator('#choices button[value=A] .style-cue').allTextContents(), ['rom', 'rom', 'rom']);
    assert.deepEqual(await page.locator('#choices button[value=B] .style-cue').allTextContents(), ['ital', 'ital', 'ital']);
  }
  assert.deepEqual(errors, []);
  console.log('Pixel 5: refined diff engine assertions passed' + (pkt20b ? ' (including 2026-12-20b cards 32, 61, 63)' : ''));
}

async function testTapTwiceAndDarkMode(browser) {
  const page = await browser.newPage({...devices['Pixel 5'], colorScheme: 'light'});
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.route('**/*', async route => {
    const url = route.request().url();
    if (!url.startsWith(origin)) return route.abort();
    const rel = url.slice(origin.length).split('?')[0] || 'index.html';
    if (rel === 'packets/index.json') return route.fulfill({json: [{id: '2026-12-17a', count: 98}]});
    return route.fulfill({path: path.join(docs, rel)});
  });
  const expectPos = re => page.locator('#position').filter({hasText: re}).waitFor();

  // --- Dark mode & scan filter tests ---
  await page.goto(`${origin}?page=2026-12-17a`);
  await expectPos(/^1\/98 /);
  await page.waitForFunction(() => document.getElementById('scan').naturalWidth > 0);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
  assert.equal(await page.getAttribute('meta[name="theme-color"]', 'content'), '#f8f6ef');
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('scan')).filter), 'none');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#choices button')).touchAction), 'manipulation');

  // Auto mode reacts live to system prefers-color-scheme changes.
  await page.emulateMedia({colorScheme: 'dark'});
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  assert.equal(await page.getAttribute('meta[name="theme-color"]', 'content'), '#121210');
  assert.match(await page.evaluate(() => getComputedStyle(document.getElementById('scan')).filter), /invert\(1(\.0)?\)\s+hue-rotate\(180deg\)/);

  // Explicit Light overrides system dark and removes scan filter.
  await page.tap('#settings');
  assert.equal(await page.getAttribute('#themeControl button[data-theme-choice="auto"]', 'aria-pressed'), 'true');
  assert.equal(await page.getAttribute('#scanFilterControl button[data-scan-choice="invert"]', 'aria-pressed'), 'true');
  await page.tap('#themeControl button[data-theme-choice="light"]');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
  assert.equal(await page.evaluate(() => localStorage.getItem('gesner_theme')), 'light');
  assert.equal(await page.getAttribute('meta[name="theme-color"]', 'content'), '#f8f6ef');
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('scan')).filter), 'none');

  // Explicit Dark persists across reload even when system is light.
  await page.tap('#themeControl button[data-theme-choice="dark"]');
  await page.tap('#dismiss');
  await page.emulateMedia({colorScheme: 'light'});
  await page.reload();
  await expectPos(/^1\/98 /);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  assert.equal(await page.getAttribute('meta[name="theme-color"]', 'content'), '#121210');
  assert.match(await page.evaluate(() => getComputedStyle(document.getElementById('scan')).filter), /invert\(1(\.0)?\)\s+hue-rotate\(180deg\)/);

  // Check #excerpt and #columnScan also receive dark scan filter.
  await page.tap('#more');
  assert.match(await page.evaluate(() => getComputedStyle(document.getElementById('excerpt')).filter), /invert\(1(\.0)?\)\s+hue-rotate\(180deg\)/);
  await page.tap('#openColumn');
  assert.match(await page.evaluate(() => getComputedStyle(document.getElementById('columnScan')).filter), /invert\(1(\.0)?\)\s+hue-rotate\(180deg\)/);
  await page.tap('#closeColumn');

  // Test Dimmed and Original scan filter modes + persistence.
  await page.tap('#settings');
  await page.tap('#scanFilterControl button[data-scan-choice="dim"]');
  assert.equal(await page.evaluate(() => localStorage.getItem('gesner_dark_scan')), 'dim');
  assert.match(await page.evaluate(() => getComputedStyle(document.getElementById('scan')).filter), /brightness\(0\.75\)\s+sepia\(0\.12\)/);
  await page.tap('#dismiss');
  await page.reload();
  await expectPos(/^1\/98 /);
  assert.match(await page.evaluate(() => getComputedStyle(document.getElementById('scan')).filter), /brightness\(0\.75\)\s+sepia\(0\.12\)/);

  await page.tap('#settings');
  await page.tap('#scanFilterControl button[data-scan-choice="original"]');
  assert.equal(await page.evaluate(() => localStorage.getItem('gesner_dark_scan')), 'original');
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('scan')).filter), 'none');
  await page.tap('#scanFilterControl button[data-scan-choice="invert"]');
  await page.tap('#dismiss');

  // --- Tap-twice-to-advance tests ---
  // 1. Single-span minor option (Card 1 s0_flag): first tap selects, switching stays, second tap advances.
  await page.tap('#choices button[value=real_error]');
  assert.equal(await page.getAttribute('#choices button[value=real_error]', 'aria-pressed'), 'true');
  await expectPos(/^1\/98 /);
  await page.tap('#choices button[value=false_alarm]');
  assert.equal(await page.getAttribute('#choices button[value=false_alarm]', 'aria-pressed'), 'true');
  assert.equal(await page.getAttribute('#choices button[value=real_error]', 'aria-pressed'), 'false');
  await expectPos(/^1\/98 /);
  await page.tap('#choices button[value=false_alarm]');
  await expectPos(/^2\/98 /);

  // 2. Multi-span card (Card 2, 3 spans): second tap scrolls to next unanswered span until all answered.
  await page.evaluate(() => {
    window.__scrolled = [];
    const orig = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function(opts) {
      window.__scrolled.push({tag: this.tagName, heading: this.querySelector('h3')?.textContent || '', opts});
      return orig.call(this, opts);
    };
  });
  const sections = page.locator('#choices > section');
  await sections.nth(0).locator('button[value=A]').tap();
  await expectPos(/^2\/98 /);
  await sections.nth(0).locator('button[value=A]').tap();
  await expectPos(/^2\/98 /);
  assert.equal(await page.evaluate(() => window.__scrolled.at(-1)?.heading), 'Span 2 of 3');

  // Test `neither` on multi-span: tapping `neither` twice never advances and focuses correction box.
  await sections.nth(1).locator('button[value=neither]').tap();
  const corr = sections.nth(1).locator('textarea[aria-label="Corrected reading"]');
  await corr.fill('μύζης');
  await sections.nth(1).locator('button[value=neither]').tap();
  await expectPos(/^2\/98 /);
  assert.equal(await sections.nth(1).locator('button[value=neither]').getAttribute('aria-pressed'), 'true');
  assert.equal(await corr.inputValue(), 'μύζης');
  assert(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Corrected reading'));

  // Answer Span 3, then tap Span 3 again -> all 3 spans answered -> advances to Card 3!
  await sections.nth(2).locator('button[value=B]').tap();
  await expectPos(/^2\/98 /);
  await sections.nth(2).locator('button[value=B]').tap();
  await expectPos(/^3\/98 /);

  // 3. Single-span A/B dispute card (Card 6): A -> B switches without advancing; B again advances; `neither` stays.
  const pkt17 = require(path.join(docs, 'packets/2026-12-17a/packet.json'));
  await page.evaluate(({storage_key, cards}) => {
    const state = JSON.parse(localStorage.getItem(storage_key)) || {};
    for (const card of cards.slice(0, 5)) {
      for (const part of card.segments || [card]) state[part.id] = {choice: part.allowed[0]};
    }
    localStorage.setItem(storage_key, JSON.stringify(state));
  }, pkt17);
  await page.reload();
  await expectPos(/^6\/98 /);
  await page.tap('#choices button[value=A]');
  assert.equal(await page.getAttribute('#choices button[value=A]', 'aria-pressed'), 'true');
  await expectPos(/^6\/98 /);
  await page.tap('#choices button[value=neither]');
  await page.locator('textarea[aria-label="Corrected reading"]').fill('custom');
  await page.tap('#choices button[value=neither]');
  await expectPos(/^6\/98 /);
  assert.equal(await page.locator('textarea[aria-label="Corrected reading"]').inputValue(), 'custom');
  await page.tap('#choices button[value=B]');
  await expectPos(/^6\/98 /);
  await page.tap('#choices button[value=B]');
  await expectPos(/^7\/98 /);

  // 4. Last card (Card 98): second tap jumps to Finish when all cards answered.
  await page.evaluate(({storage_key, cards}) => {
    const state = {};
    for (const card of cards.slice(0, cards.length - 1)) {
      for (const part of card.segments || [card]) state[part.id] = {choice: part.allowed[0]};
    }
    localStorage.setItem(storage_key, JSON.stringify(state));
  }, pkt17);
  await page.reload();
  await expectPos(/^98\/98 /);
  await page.tap('#choices button[value=A]');
  await expectPos(/^98\/98 /);
  await page.tap('#choices button[value=A]');
  await expectPos(/98 cards reviewed/);
  assert(await page.locator('#finish').isVisible());

  assert.deepEqual(errors, []);
  console.log('Pixel 5: dark mode (auto/light/dark + invert/dim/original) and tap-twice-to-advance passed');
}

(async () => {
  const browser = await chromium.launch({executablePath: chromium.executablePath()});
  try {
    await test(browser);
    await testDiffs(browser);
    await testTapTwiceAndDarkMode(browser);
  } finally { await browser.close(); }
})();
