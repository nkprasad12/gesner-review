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

  // --- Dark mode, PWA manifest & scan filter tests ---
  const manifest = JSON.parse(fs.readFileSync(path.join(docs, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.background_color, '#121210', 'manifest background_color must be dark');
  assert.equal(manifest.theme_color, '#121210', 'manifest theme_color must be dark');

  await page.goto(`${origin}?page=2026-12-17a`);
  await expectPos(/^1\/98 /);
  await page.waitForFunction(() => document.getElementById('scan').naturalWidth > 0);
  assert.equal(await page.evaluate(() => document.getElementById('zoom').tagName), 'DIV', 'portrait: #zoom must not be an <a> link');
  assert.equal(await page.getAttribute('meta[name="color-scheme"]', 'content'), 'dark light');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'light');
  assert.deepEqual(await page.locator('meta[name="theme-color"]').evaluateAll(els => els.map(e => e.content)), ['#f8f6ef', '#f8f6ef']);
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('scan')).filter), 'none');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#choices button')).touchAction), 'manipulation');

  // Auto mode reacts live to system prefers-color-scheme changes.
  await page.emulateMedia({colorScheme: 'dark'});
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'dark');
  assert.deepEqual(await page.locator('meta[name="theme-color"]').evaluateAll(els => els.map(e => e.content)), ['#121210', '#121210']);
  assert.match(await page.evaluate(() => getComputedStyle(document.getElementById('scan')).filter), /invert\(1(\.0)?\)\s+hue-rotate\(180deg\)/);

  // Explicit Light overrides system dark and removes scan filter.
  await page.tap('#settings');
  assert.equal(await page.getAttribute('#themeControl button[data-theme-choice="auto"]', 'aria-pressed'), 'true');
  assert.equal(await page.getAttribute('#scanFilterControl button[data-scan-choice="invert"]', 'aria-pressed'), 'true');
  await page.tap('#themeControl button[data-theme-choice="light"]');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'light');
  assert.equal(await page.evaluate(() => localStorage.getItem('gesner_theme')), 'light');
  assert.deepEqual(await page.locator('meta[name="theme-color"]').evaluateAll(els => els.map(e => e.content)), ['#f8f6ef', '#f8f6ef']);
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('scan')).filter), 'none');

  // Explicit Dark persists across reload even when system is light.
  await page.tap('#themeControl button[data-theme-choice="dark"]');
  await page.tap('#dismiss');
  await page.emulateMedia({colorScheme: 'light'});
  await page.reload();
  await expectPos(/^1\/98 /);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'dark');
  assert.deepEqual(await page.locator('meta[name="theme-color"]').evaluateAll(els => els.map(e => e.content)), ['#121210', '#121210']);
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

async function testLandscape(browser) {
  const has20b = fs.existsSync(path.join(docs, 'packets/2026-12-20b/packet.json'));
  const pkt17 = JSON.parse(fs.readFileSync(path.join(docs, 'packets/2026-12-17a/packet.json'), 'utf8'));
  const pkt20b = has20b ? JSON.parse(fs.readFileSync(path.join(docs, 'packets/2026-12-20b/packet.json'), 'utf8')) : null;

  const routePacket = async page => {
    await page.route('**/*', async route => {
      const url = route.request().url();
      if (!url.startsWith(origin)) return route.abort();
      const rel = url.slice(origin.length).split('?')[0] || 'index.html';
      if (rel === 'packets/index.json') {
        const list = [{id: '2026-12-17a', count: pkt17.cards.length}];
        if (pkt20b) list.push({id: '2026-12-20b', count: pkt20b.cards.length});
        return route.fulfill({json: list});
      }
      return route.fulfill({path: path.join(docs, rel)});
    });
  };

  // --- Portrait checks: left-handed nav order & dark-mode no-halo ---
  const portPage = await browser.newPage({...devices['Pixel 5'], colorScheme: 'dark'});
  portPage.setDefaultTimeout(5000);
  const portErrors = [];
  portPage.on('pageerror', err => portErrors.push(err));
  portPage.on('console', msg => { if (msg.type() === 'error') portErrors.push(msg.text()); });
  await routePacket(portPage);
  await portPage.goto(`${origin}?page=${pkt20b ? '2026-12-20b' : '2026-12-17a'}`);
  await portPage.waitForFunction(() => document.getElementById('scan').naturalWidth > 0);
  const portCheck = await portPage.evaluate(() => {
    const rect = id => document.getElementById(id).getBoundingClientRect();
    const imgShadow = id => getComputedStyle(document.getElementById(id)).boxShadow;
    return {
      nextLeftOfBack: rect('next').left < rect('back').left,
      finishLeftOfJump: rect('finishReview').left < rect('jump').left,
      landHidden: getComputedStyle(document.getElementById('landFooter')).display === 'none',
      scanShadow: imgShadow('scan'),
      detailShadow: imgShadow('detail'),
    };
  });
  assert.equal(portCheck.nextLeftOfBack, true, 'portrait: Next must be left of Back');
  assert.equal(portCheck.finishLeftOfJump, true, 'portrait: Finish must be left of Next unanswered');
  assert.equal(portCheck.landHidden, true, 'portrait: landscape footer must be hidden');
  assert.equal(portCheck.scanShadow, 'none', 'portrait dark: #scan has no box-shadow halo');
  assert.equal(portCheck.detailShadow, 'none', 'portrait dark: #detail has no box-shadow halo');
  assert.deepEqual(portErrors, []);
  await portPage.close();

  // --- Desktop tall viewport check: Option C must NOT activate above 560px height ---
  const deskPage = await browser.newPage({viewport: {width: 1280, height: 800}, colorScheme: 'dark'});
  await routePacket(deskPage);
  await deskPage.goto(`${origin}?page=2026-12-17a`);
  await deskPage.waitForFunction(() => document.getElementById('scan').naturalWidth > 0);
  assert.equal(
    await deskPage.evaluate(() => getComputedStyle(document.getElementById('landFooter')).display),
    'none',
    'desktop 1280x800 must keep normal layout (no landscape phone chrome)',
  );
  await deskPage.close();

  // --- Pixel 5 Landscape (851x393) Option C suite ---
  const page = await browser.newPage({
    ...devices['Pixel 5'],
    viewport: {width: 851, height: 393},
    colorScheme: 'dark',
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', err => errors.push(err));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await routePacket(page);

  const waitVisibleImages = () => page.waitForFunction(() => {
    const imgs = [...document.querySelectorAll('img')].filter(img => {
      const r = img.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    return imgs.length > 0 && imgs.every(img => img.complete && img.naturalWidth > 0);
  });

  const assertZeroOverflowAndNoHalo = async label => {
    await waitVisibleImages();
    const res = await page.evaluate(() => {
      const doc = document.documentElement;
      const imgs = [...document.querySelectorAll('img')].filter(img => {
        const r = img.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      }).map(img => ({id: img.id, shadow: getComputedStyle(img).boxShadow}));
      return {
        sw: doc.scrollWidth, cw: doc.clientWidth,
        sh: doc.scrollHeight, ch: doc.clientHeight,
        imgs,
      };
    });
    assert(res.sw <= res.cw && res.sh <= res.ch,
      `${label}: overflow detected (${res.sw}x${res.sh} > ${res.cw}x${res.ch})`);
    for (const img of res.imgs) {
      assert.equal(img.shadow, 'none', `${label}: dark-mode #${img.id} must have boxShadow none`);
    }
  };

  const openCard = async (pkt, cardNum) => {
    await page.goto(origin);
    await page.evaluate(({storage_key, cards, targetIdx}) => {
      localStorage.setItem('gesner_theme', 'dark');
      localStorage.setItem('gesner_dark_scan', 'invert');
      const state = {};
      for (const card of cards.slice(0, targetIdx)) {
        for (const part of card.segments || [card]) state[part.id] = {choice: part.allowed[0]};
      }
      localStorage.setItem(storage_key, JSON.stringify(state));
    }, {storage_key: pkt.storage_key, cards: pkt.cards, targetIdx: cardNum - 1});
    await page.goto(`${origin}?page=${pkt.id}`);
    await page.locator('#position').filter({hasText: new RegExp(`^${cardNum}/${pkt.cards.length}\\b`)}).waitFor();
    await waitVisibleImages();
  };

  // 1. Multi-span Card 2 (17a): zero overflow, span tab switching, Next span ->, tap-twice 1->2->3->Card 3.
  await openCard(pkt17, 2);
  await assertZeroOverflowAndNoHalo('17a Card 2 multi-span');

  // Verify left-handed bottom bar order: Next < Back < Note < Can't tell < Neither
  const barOrder = await page.evaluate(() => {
    const x = sel => document.querySelector(sel).getBoundingClientRect().left;
    return [
      x('#landNext'),
      x('#landBack'),
      x('#landActions button[data-action="note"]'),
      x('#landActions button[data-land-choice="cant_tell"]'),
      x('#landActions button[data-land-choice="neither"]'),
    ];
  });
  for (let i = 1; i < barOrder.length; i++) {
    assert(barOrder[i - 1] < barOrder[i], `landscape bottom bar left-handed order violated: ${JSON.stringify(barOrder)}`);
  }

  // Only 1 span section is visible at a time in landscape.
  assert.equal(await page.locator('#choices > section').evaluateAll(els =>
    els.filter(el => getComputedStyle(el).display !== 'none').length), 1);

  // Switch span via tab tap.
  await page.locator('#spanTabs button').nth(2).tap();
  assert.equal(await page.locator('#spanTabs button').nth(2).getAttribute('aria-selected'), 'true');
  await page.locator('#spanTabs button').nth(0).tap();
  assert.equal(await page.locator('#spanTabs button').nth(0).getAttribute('aria-selected'), 'true');

  // Select Span 1 option A -> #landNext becomes "Next span →"; tap-twice steps Span 1 -> Span 2 -> Span 3 -> Card 3.
  await page.locator('#choices section.span-active button[value=A]').tap();
  assert.equal(await page.locator('#landNext').textContent(), 'Next span →');
  await page.locator('#choices section.span-active button[value=A]').tap();
  assert.equal(await page.locator('#spanTabs button').nth(1).getAttribute('aria-selected'), 'true');
  assert.match(await page.locator('#spanTabs button').nth(0).textContent(), /1 ✓/);

  // Answer Span 2 via A, tap Next span -> button to step to Span 3.
  await page.locator('#choices section.span-active button[value=A]').tap();
  assert.equal(await page.locator('#landNext').textContent(), 'Next span →');
  await page.tap('#landNext');
  assert.equal(await page.locator('#spanTabs button').nth(2).getAttribute('aria-selected'), 'true');

  // Answer Span 3 via B, tap again -> all spans answered -> advances to Card 3!
  await page.locator('#choices section.span-active button[value=B]').tap();
  assert.equal(await page.locator('#landNext').textContent(), 'Next');
  await page.locator('#choices section.span-active button[value=B]').tap();
  await page.locator('#position').filter({hasText: /^3\/98\b/}).waitFor();

  // 2. Agreed Card 72 (17a) & Flag Card 1 (17a): zero overflow, left-handed [Next][Back] | [Note][Can't tell].
  await openCard(pkt17, 72);
  await assertZeroOverflowAndNoHalo('17a Card 72 agreed');
  assert.equal(await page.locator('#landActions button[data-land-choice="neither"]').count(), 0);
  assert(await page.locator('#choices button[value=agreed_ok]').isVisible());
  assert(await page.locator('#choices button[value=agreed_error]').isVisible());

  await openCard(pkt17, 1);
  await assertZeroOverflowAndNoHalo('17a Card 1 s0_flag');
  assert(await page.locator('#choices button[value=real_error]').isVisible());
  assert(await page.locator('#choices button[value=false_alarm]').isVisible());

  // 3. 2026-12-20b cards (Card 32, Card 63, Card 39 Zoom, Context split-pane, Neither/Note sheet).
  if (pkt20b) {
    // Card 32: zero overflow, left-handed top bar, scan-tap Zoom, backdrop dismiss + smart revert, [Context] split-pane.
    await openCard(pkt20b, 32);
    await assertZeroOverflowAndNoHalo('20b Card 32 default');

    // Verify left-handed top bar order on Card 32 (has detail): [Zoom] [Context] [Column] [⚙] … [position] [question] [‹]
    const assertTopBarOrder = async (ids, label) => {
      const check = await page.evaluate(list => {
        const hdr = document.querySelector('body > header').getBoundingClientRect();
        const rects = list.map(id => {
          const r = document.getElementById(id).getBoundingClientRect();
          return {id, left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width};
        });
        return {hdr: {top: hdr.top, bottom: hdr.bottom, right: hdr.right}, rects};
      }, ids);
      for (let i = 0; i < check.rects.length; i++) {
        const cur = check.rects[i];
        assert(cur.width > 0, `${label}: #${cur.id} must be visible`);
        assert(cur.top >= check.hdr.top - 1 && cur.bottom <= check.hdr.bottom + 1,
          `${label}: #${cur.id} must stay on a single line inside header`);
        if (i > 0) {
          assert(check.rects[i - 1].right <= cur.left + 1,
            `${label}: #${check.rects[i - 1].id} (${check.rects[i - 1].right}) must be strictly left of #${cur.id} (${cur.left})`);
        }
      }
      assert(check.rects.at(-1).right <= check.hdr.right + 1, `${label}: rightmost header item must stay in viewport`);
    };
    await assertTopBarOrder(['landZoom', 'landContext', 'landColumn', 'settings', 'position', 'question', 'home'], 'Card 32 top bar');

    // Track popups to guarantee tapping scan crops NEVER opens a raw-JPEG tab/window.
    let popups = 0;
    page.context().on('page', () => { popups++; });

    // Tapping #scan toggles Zoom on Card 32 (has detail); tapping #detail toggles back.
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('scan')).cursor), 'pointer');
    await page.tap('#scan');
    await page.waitForFunction(() => document.getElementById('detail').naturalWidth > 0);
    assert.equal(await page.evaluate(() => document.body.classList.contains('land-zoom')), true);
    assert.equal(await page.getAttribute('#landZoom', 'aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('detail')).cursor), 'pointer');
    await page.tap('#detail');
    assert.equal(await page.evaluate(() => document.body.classList.contains('land-zoom')), false);
    assert.equal(await page.getAttribute('#landZoom', 'aria-pressed'), 'false');
    assert.equal(await page.locator('#scan').isVisible(), true);
    assert.equal(popups, 0, 'tapping zoomable scan must not open a new tab');

    // Backdrop click on #preferences: clicking inside keeps open, clicking backdrop dismisses.
    await page.tap('#settings');
    assert.equal(await page.evaluate(() => document.getElementById('preferences').open), true);
    await page.tap('#settingsTitle');
    assert.equal(await page.evaluate(() => document.getElementById('preferences').open), true);
    const prefRect = await page.locator('#preferences').boundingBox();
    await page.touchscreen.tap(Math.max(4, prefRect.x / 2), prefRect.y + 20);
    assert.equal(await page.evaluate(() => document.getElementById('preferences').open), false);

    // Smart revert: accidental Neither from unanswered + Escape -> reverts to unanswered.
    const posBeforeUnanswered = await page.locator('#position').textContent();
    await page.locator('#landActions button[data-land-choice="neither"]').tap();
    await page.waitForFunction(() => document.getElementById('editorSheet').open);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.getElementById('editorSheet').open), false);
    assert.equal(await page.locator('#landActions button[data-land-choice="neither"]').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#landNext').textContent(), 'Skip');
    assert.equal(await page.locator('#position').textContent(), posBeforeUnanswered);

    // Smart revert: accidental Neither from A + backdrop tap with blank text -> reverts to A.
    await page.locator('#choices button[value=A]').tap();
    assert.equal(await page.getAttribute('#choices button[value=A]', 'aria-pressed'), 'true');
    await page.locator('#landActions button[data-land-choice="neither"]').tap();
    await page.waitForFunction(() => document.getElementById('editorSheet').open && document.getElementById('sheetScan').naturalWidth > 0);
    // Tapping #sheetScan toggles sheet zoom on Card 32 (has detail) without closing the dialog.
    assert.equal(await page.getAttribute('#sheetZoom', 'aria-pressed'), 'false');
    await page.tap('#sheetScan');
    assert.equal(await page.getAttribute('#sheetZoom', 'aria-pressed'), 'true');
    assert.equal(await page.locator('#sheetScan').evaluate(el => el.classList.contains('sheet-zoomed')), true);
    await page.tap('#sheetScan');
    assert.equal(await page.getAttribute('#sheetZoom', 'aria-pressed'), 'false');
    // Tapping inside dialog header does not dismiss.
    await page.tap('#sheetLoc');
    assert.equal(await page.evaluate(() => document.getElementById('editorSheet').open), true);
    // Tapping backdrop below #editorSheet dismisses and reverts to A!
    const sheetRect = await page.locator('#editorSheet').boundingBox();
    await page.touchscreen.tap(425, Math.min(385, sheetRect.y + sheetRect.height + 60));
    assert.equal(await page.evaluate(() => document.getElementById('editorSheet').open), false);
    assert.equal(await page.getAttribute('#choices button[value=A]', 'aria-pressed'), 'true');
    assert.equal(await page.locator('#landActions button[data-land-choice="neither"]').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.evaluate(({key, id}) => JSON.parse(localStorage.getItem(key))[id].choice,
      {key: pkt20b.storage_key, id: pkt20b.cards[31].id}), 'A');

    // Blank Neither + Done -> keeps 'neither' ("reading unknown"); reopening & backdrop dismiss keeps 'neither'.
    await page.locator('#landActions button[data-land-choice="neither"]').tap();
    await page.waitForFunction(() => document.getElementById('editorSheet').open);
    await page.tap('#sheetDone');
    assert.equal(await page.evaluate(() => document.getElementById('editorSheet').open), false);
    assert.equal(await page.locator('#landActions button[data-land-choice="neither"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.getAttribute('#choices button[value=A]', 'aria-pressed'), 'false');
    await page.locator('#landActions button[data-land-choice="neither"]').tap();
    await page.waitForFunction(() => document.getElementById('editorSheet').open);
    await page.mouse.click(425, Math.min(385, sheetRect.y + sheetRect.height + 60));
    assert.equal(await page.evaluate(() => document.getElementById('editorSheet').open), false);
    assert.equal(await page.locator('#landActions button[data-land-choice="neither"]').getAttribute('aria-pressed'), 'true');

    // Neither + typed text + backdrop tap -> keeps 'neither' AND typed text!
    await page.locator('#choices button[value=A]').tap();
    await page.locator('#landActions button[data-land-choice="neither"]').tap();
    await page.waitForFunction(() => document.getElementById('editorSheet').open);
    await page.locator('#sheetInput').fill('typed before backdrop');
    await page.touchscreen.tap(425, Math.min(385, sheetRect.y + sheetRect.height + 60));
    assert.equal(await page.evaluate(() => document.getElementById('editorSheet').open), false);
    assert.equal(await page.locator('#landActions button[data-land-choice="neither"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(({key, id}) => JSON.parse(localStorage.getItem(key))[id].corrected_text,
      {key: pkt20b.storage_key, id: pkt20b.cards[31].id}), 'typed before backdrop');

    // Note mode + backdrop tap -> keeps note and does not change choice.
    await page.locator('#choices button[value=B]').tap();
    await page.locator('#landActions button[data-action="note"]').tap();
    await page.waitForFunction(() => document.getElementById('editorSheet').open);
    await page.locator('#sheetInput').fill('note before backdrop');
    await page.touchscreen.tap(425, Math.min(385, sheetRect.y + sheetRect.height + 60));
    assert.equal(await page.evaluate(() => document.getElementById('editorSheet').open), false);
    assert.equal(await page.getAttribute('#choices button[value=B]', 'aria-pressed'), 'true');
    assert(await page.locator('#landActions button[data-action="note"]').evaluate(el => el.classList.contains('has-note')));
    assert.equal(await page.locator('#landNext').textContent(), 'Next');

    // Open [Context] split-pane.
    await page.tap('#landContext');
    await page.waitForFunction(() => document.getElementById('excerpt').naturalWidth > 0);
    await assertZeroOverflowAndNoHalo('20b Card 32 context split-pane');
    const split = await page.evaluate(() => {
      const ctx = document.getElementById('context').getBoundingClientRect();
      const ch = document.getElementById('choices').getBoundingClientRect();
      const nxt = document.getElementById('landNext').getBoundingClientRect();
      const bck = document.getElementById('landBack').getBoundingClientRect();
      return {
        hasClass: document.body.classList.contains('land-context'),
        nonOverlapping: ctx.right <= ch.left + 1,
        nextLeftOfBack: nxt.left < bck.left,
      };
    });
    assert.equal(split.hasClass, true, 'land-context class active');
    assert.equal(split.nonOverlapping, true, '#context left of #choices without overlapping');
    assert.equal(split.nextLeftOfBack, true, 'split-pane: Next left of Back');

    // Next resets Context cleanly.
    await page.tap('#landNext');
    await page.locator('#position').filter({hasText: /^33\/63\b/}).waitFor();
    assert.equal(await page.evaluate(() => document.body.classList.contains('land-context')), false);
    assert.equal(await page.getAttribute('#landContext', 'aria-expanded'), 'false');

    // Back to Card 32: test [Neither] sheet (Start from B, edit, Done, reload persistence) + [Note] sheet.
    await page.tap('#landBack');
    await page.locator('#position').filter({hasText: /^32\/63\b/}).waitFor();
    await page.locator('#landActions button[data-land-choice="neither"]').tap();
    await page.waitForFunction(() => document.getElementById('editorSheet').open && document.getElementById('sheetScan').naturalWidth > 0);
    await assertZeroOverflowAndNoHalo('20b Card 32 Neither sheet');
    const sheetOrder = await page.evaluate(() => {
      const done = document.getElementById('sheetDone').getBoundingClientRect();
      const title = document.getElementById('sheetTitle').getBoundingClientRect();
      const mode = document.getElementById('sheetMode').getBoundingClientRect();
      const sheet = document.getElementById('editorSheet').getBoundingClientRect();
      return {doneLeft: done.left < title.left && title.left < mode.left, topAnchored: sheet.top <= 2 && sheet.bottom <= 220};
    });
    assert.equal(sheetOrder.doneLeft, true, 'sheet: Done on left, mode switch on right');
    assert.equal(sheetOrder.topAnchored, true, 'sheet: anchored cleanly at top above keyboard');

    await page.locator('#sheetFrom button', {hasText: 'Start from B'}).tap();
    assert.equal(await page.locator('#sheetInput').inputValue(), pkt20b.cards[31].options.B);
    await page.locator('#sheetInput').fill('et quodcunque custom');
    await page.tap('#sheetDone');
    assert.equal(await page.evaluate(() => document.getElementById('editorSheet').open), false);

    // Open [Note] sheet, type a note, confirm persistence across reload and Note indicator.
    await page.locator('#landActions button[data-action="note"]').tap();
    await page.waitForFunction(() => document.getElementById('editorSheet').open);
    await page.locator('#sheetInput').fill('clear n in print');
    await page.tap('#sheetDone');
    assert(await page.locator('#landActions button[data-action="note"]').evaluate(el => el.classList.contains('has-note')));

    // Reload jumps to next unanswered card (33/63); Back returns to Card 32 with Neither + Note persisted!
    await page.reload();
    await page.locator('#position').filter({hasText: /^33\/63\b/}).waitFor();
    await page.tap('#landBack');
    await page.locator('#position').filter({hasText: /^32\/63\b/}).waitFor();
    assert.equal(await page.locator('#landActions button[data-land-choice="neither"]').getAttribute('aria-pressed'), 'true');
    assert(await page.locator('#landActions button[data-action="note"]').evaluate(el => el.classList.contains('has-note')));
    await page.locator('#landActions button[data-land-choice="neither"]').tap();
    assert.equal(await page.locator('#sheetInput').inputValue(), 'et quodcunque custom');
    await page.tap('#sheetMode');
    assert.equal(await page.locator('#sheetInput').inputValue(), 'clear n in print');
    await page.tap('#sheetDone');

    // Open Full lines info dialog: tap inside stays open, backdrop tap dismisses cleanly.
    await page.locator('#landMeta button', {hasText: 'Full lines'}).tap();
    assert.equal(await page.evaluate(() => document.getElementById('infoSheet').open), true);
    await page.tap('#infoTitle');
    assert.equal(await page.evaluate(() => document.getElementById('infoSheet').open), true);
    const infoRect = await page.locator('#infoSheet').boundingBox();
    await page.touchscreen.tap(Math.max(4, infoRect.x / 2), infoRect.y + 20);
    assert.equal(await page.evaluate(() => document.getElementById('infoSheet').open), false);

    // Card 63 (long wrapped with style badges + Sample tag): zero overflow, left-handed top bar, no Zoom, scan tap is no-op.
    await openCard(pkt20b, 63);
    await assertZeroOverflowAndNoHalo('20b Card 63 long wrapped');
    assert.equal(await page.locator('#landZoom').isVisible(), false);
    await assertTopBarOrder(['landContext', 'landColumn', 'settings', 'position', 'question', 'home'], 'Card 63 top bar with Sample tag');
    assert.notEqual(await page.evaluate(() => getComputedStyle(document.getElementById('scan')).cursor), 'pointer');
    await page.tap('#scan');
    assert.equal(await page.evaluate(() => document.body.classList.contains('land-zoom')), false);
    assert.equal(await page.locator('#scan').isVisible(), true);
    assert.equal(popups, 0, 'tapping non-zoomable scan must not open a new tab');
    await page.locator('#landActions button[data-action="note"]').tap();
    await page.waitForFunction(() => document.getElementById('editorSheet').open);
    await page.tap('#sheetScan');
    assert.equal(await page.locator('#sheetScan').evaluate(el => el.classList.contains('sheet-zoomed')), false);
    await page.tap('#sheetDone');

    // Card 39: [Zoom] swaps #detail in-place, zero overflow, resets on Next.
    await openCard(pkt20b, 39);
    assert.equal(await page.locator('#landZoom').isVisible(), true);
    assert.equal(await page.locator('#detail').isVisible(), false);
    await page.tap('#landZoom');
    await page.waitForFunction(() => document.getElementById('detail').naturalWidth > 0);
    await assertZeroOverflowAndNoHalo('20b Card 39 zoomed');
    assert.equal(await page.locator('#detail').isVisible(), true);
    assert.equal(await page.locator('#scan').isVisible(), false);
    assert.equal(await page.getAttribute('#landZoom', 'aria-pressed'), 'true');

    await page.tap('#landNext');
    await page.locator('#position').filter({hasText: /^40\/63\b/}).waitFor();
    assert.equal(await page.evaluate(() => document.body.classList.contains('land-zoom')), false);
    assert.equal(await page.locator('#scan').isVisible(), true);
  }

  // Column modal in landscape dark mode also has no image halo.
  await page.tap('#landColumn');
  await page.waitForFunction(() => document.getElementById('columnScan').naturalWidth > 0);
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('columnScan')).boxShadow), 'none');
  await page.tap('#closeColumn');

  assert.deepEqual(errors, []);
  await page.close();
  console.log('Pixel 5 Landscape (851x393): Option C zero-overflow, left-handed nav, Zoom, Context split-pane, multi-span stepper, Neither/Note sheet, and dark-mode no-halo passed');
}

(async () => {
  const browser = await chromium.launch({executablePath: chromium.executablePath()});
  try {
    await test(browser);
    await testDiffs(browser);
    await testTapTwiceAndDarkMode(browser);
    await testLandscape(browser);
  } finally { await browser.close(); }
})();
