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

    // 8. Three options handled cleanly (unioning inner-grapheme diffs across all differing peers).
    const tri = diffViews(['et quodcumque est', 'et quodcunque est', 'et quodcvnque est']);
    assertEq(chTexts(tri.views[0]), ['um'], '3-opt A');
    assertEq(chTexts(tri.views[1]), ['un'], '3-opt B');
    assertEq(chTexts(tri.views[2]), ['vn'], '3-opt C');

    // 8b. 3-way Neither combining edits from both A and B inside one word (2026-12-21b Card 6).
    const c6 = diffViews([
      '<hw>RADVLANVS</hw>, a, um. Adi. [<gr>ξυστρινὸς</gr>] Radulana pix <i>dicta,</i>',
      '<hw>RADVLANVS</hw>, a, um. Adi. [<gr>ξυστικὸς</gr>] Radulana pix <i>dicta,</i>',
      '<hw>RADVLANVS</hw>, a, um. Adi. [<gr>ξυστρικὸς</gr>] Radulana pix <i>dicta,</i>',
    ]);
    assertEq(chTexts(c6.views[0]), ['ρ', 'ν'], '21b card6 A highlights rho and nu');
    assertEq(chTexts(c6.views[1]), ['κ'], '21b card6 B highlights kappa');
    assertEq(chTexts(c6.views[2]), ['ρ', 'κ'], '21b card6 Neither highlights both rho and kappa');

    // 9. 3-way Neither spot-check: combining A & B, and accidental typo surfacing out of elision.
    const c8A = '<hw>QVANDOQVĬDEM</hw>. [<gr>ὅτε, ὁπηνίκα, ἐπειδήπερ</gr>] <i>Coniunctio cau-</i>';
    const c8B = '<hw>QVANDOQVĪDEM</hw>. [<gr>ὅπου, ὁπηνίκα, ἐπειδήπερ</gr>] <i>Coniunctio cau-</i>';
    const c8Combined = '<hw>QVANDOQVĬDEM</hw>. [<gr>ὅπου, ὁπηνίκα, ἐπειδήπερ</gr>] <i>Coniunctio cau-</i>';
    const c8Typo = '<hw>QVANDOQVĬDEM</hw>. [<gr>ὅπου, ὁπηνίκα, ἐπειδήπερ</gr>] <i>Coniuctio cau-</i>';
    const dComb = diffViews([c8A, c8B, c8Combined]);
    assertEq(dComb.compact, true, 'c8 combined stays elided');
    assertEq(chTexts(dComb.views[0]), ['Ĭ', 'τε'], 'c8 combined A');
    assertEq(chTexts(dComb.views[1]), ['Ī', 'που'], 'c8 combined B');
    assertEq(chTexts(dComb.views[2]), ['Ĭ', 'που'], 'c8 combined Neither');

    const dTypo = diffViews([c8A, c8B, c8Typo]);
    assertEq(chTexts(dTypo.views[0]), ['Ĭ', 'τε', 'n'], 'c8 typo A pinpoints missing n');
    assertEq(chTexts(dTypo.views[1]), ['Ī', 'που', 'n'], 'c8 typo B pinpoints missing n');
    assertEq(diffTexts(dTypo.views[2]), ['QVANDOQVĬDEM', 'ὅπου', 'Coniuctio'], 'c8 typo pops out of elision');

    // 10. Markup tag sanity checker.
    assertEq(checkMarkupTags('plain text'), null, 'plain text valid');
    assertEq(checkMarkupTags('<hw type="alt"><sic corr="STVOSVS">STVOSV5</sic></hw> <gap reason="damage"/>'), null, 'valid nested + self-closing');
    assertEq(checkMarkupTags('<i>pro</i> <gr>πρινή. ¶ 13 <i>Obs.</i> Quam,'), 'Unclosed <gr>', 'unclosed gr');
    assertEq(checkMarkupTags('<i><gr>foo</i></gr>'), 'Unexpected </i>', 'mismatched close tag');
    assertEq(checkMarkupTags('foo </gr> bar'), 'Unexpected </gr>', 'stray close tag');
    assertEq(checkMarkupTags('foo <gr bar'), 'Malformed tag', 'unterminated angle bracket');
    assertEq(checkMarkupTags('foo gr> bar'), 'Malformed tag', 'stray >');
    assertEq(checkMarkupTags('<g>foo</g>'), 'Unknown <g>', 'unknown tag');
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

async function testNeitherPreview(browser) {
  const pkt17 = JSON.parse(fs.readFileSync(path.join(docs, 'packets/2026-12-17a/packet.json'), 'utf8'));
  const imgSample = pkt17.cards.find(c => c.detail && c.image && c.context?.image);
  const synPacket = {
    id: 'test-neither-preview',
    storage_key: 'gesner_test_neither_preview',
    cards: [
      {
        id: 'syn-c1',
        kind: 'dispute',
        group: 'g2_unsure',
        column: 'v4c0022',
        line: 31,
        seg_line: 31,
        tier: 'S1',
        options: {
          A: '<hw>QVANDOQVĬDEM</hw>. [<gr>ὅτε, ὁπηνίκα, ἐπειδήπερ</gr>] <i>Coniunctio cau-</i>',
          B: '<hw>QVANDOQVĪDEM</hw>. [<gr>ὅπου, ὁπηνίκα, ἐπειδήπερ</gr>] <i>Coniunctio cau-</i>',
        },
        allowed: ['A', 'B', 'neither', 'cant_tell'],
        caption: '',
        image: 'img.jpg',
        detail: 'detail.jpg',
        targetY: imgSample.targetY,
        context: {image: 'context.jpg', boundsY: imgSample.context.boundsY},
      },
      {
        id: 'syn-plain',
        kind: 'dispute',
        group: 'g3_s1_escalated',
        column: 'v3c1177',
        line: 63,
        seg_line: 63,
        tier: 'S1',
        options: {
          A: 'Fast. 6, 318 Et quae puniceas versat asella molas. Martial. 1, 4, 57',
          B: 'Fast. 6, 318 Et quae pumiceas versat asella molas. Martial. 1, 4, 57',
        },
        allowed: ['A', 'B', 'neither', 'cant_tell'],
        caption: '',
        image: 'img.jpg',
        detail: 'detail.jpg',
        targetY: imgSample.targetY,
        context: {image: 'context.jpg', boundsY: imgSample.context.boundsY},
      },
      {
        id: 'syn-multi',
        kind: 'dispute',
        group: 'g2_unsure',
        column: 'v3c1184',
        line: 104,
        seg_line: 104,
        tier: 'S1',
        options: {
          A: '<hw>PV̆RO</hw>, āre. Varro',
          B: '<hw>PV̄RO</hw>, āre. <i>Varro</i>',
        },
        gaps: ['', 'āre.', ''],
        segments: [
          {id: 'syn-multi#s1', span_index: 1, options: {A: '<hw>PV̆RO</hw>,', B: '<hw>PV̄RO</hw>,'}, plain_options: {A: 'PV̆RO,', B: 'PV̄RO,'}, allowed: ['A', 'B', 'neither', 'cant_tell']},
          {id: 'syn-multi#s2', span_index: 2, options: {A: 'Varro', B: '<i>Varro</i>'}, plain_options: {A: 'Varro', B: 'Varro'}, allowed: ['A', 'B', 'neither', 'cant_tell']},
        ],
        caption: '',
        image: 'img.jpg',
        detail: 'detail.jpg',
        targetY: imgSample.targetY,
        context: {image: 'context.jpg', boundsY: imgSample.context.boundsY},
      },
    ],
    columns: pkt17.columns,
  };

  const imgMap = {
    'img.jpg': path.join(docs, 'packets/2026-12-17a', imgSample.image),
    'detail.jpg': path.join(docs, 'packets/2026-12-17a', imgSample.detail),
    'context.jpg': path.join(docs, 'packets/2026-12-17a', imgSample.context.image),
  };

  const routeSynthetic = async page => {
    await page.route('**/*', async route => {
      const url = route.request().url();
      if (!url.startsWith(origin)) return route.abort();
      const rel = url.slice(origin.length).split('?')[0] || 'index.html';
      if (rel === 'packets/index.json') return route.fulfill({json: [{id: synPacket.id, count: synPacket.cards.length}]});
      if (rel === `packets/${synPacket.id}/packet.json`) return route.fulfill({json: synPacket});
      const prefix = `packets/${synPacket.id}/`;
      if (rel.startsWith(prefix) && imgMap[rel.slice(prefix.length)]) {
        return route.fulfill({path: imgMap[rel.slice(prefix.length)]});
      }
      return route.fulfill({path: path.join(docs, rel)});
    });
  };

  // --- Landscape tests (851x393, dark mode) ---
  const page = await browser.newPage({
    ...devices['Pixel 5'],
    viewport: {width: 851, height: 393},
    colorScheme: 'dark',
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', err => errors.push(err));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await routeSynthetic(page);
  await page.goto(`${origin}?page=${synPacket.id}`);
  await page.locator('#position').filter({hasText: /^1\/3\b/}).waitFor();
  await page.waitForFunction(() => document.getElementById('scan').naturalWidth > 0);

  const previewBtn = page.locator('#choices section.span-active button.neither-preview');
  const btnA = page.locator('#choices section.span-active button[value=A]');
  const btnB = page.locator('#choices section.span-active button[value=B]');

  // Initially hidden; A & B show standard 2-way diff with elided suffix.
  assert.equal(await previewBtn.isVisible(), false);
  assert.deepEqual(await btnA.locator('mark.ch').allTextContents(), ['Ĭ', 'τε']);
  assert.deepEqual(await btnB.locator('mark.ch').allTextContents(), ['Ī', 'που']);
  assert.equal(await btnA.locator('.elide').count(), 1);

  // Open Neither, enter combined reading -> 3-way diff, full-width preview, A/B stay 50/50.
  const combined = '<hw>QVANDOQVĬDEM</hw>. [<gr>ὅπου, ὁπηνίκα, ἐπειδήπερ</gr>] <i>Coniunctio cau-</i>';
  await page.locator('#landActions button[data-land-choice="neither"]').tap();
  await page.waitForFunction(() => document.getElementById('editorSheet').open);
  await page.locator('#sheetInput').fill(combined);
  await page.tap('#sheetDone');

  assert.equal(await previewBtn.isVisible(), true);
  assert.equal(await previewBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(await previewBtn.locator('.neither-edit').textContent(), 'Edit');
  assert.equal(await previewBtn.evaluate(el => getComputedStyle(el, '::after').content), 'none');
  assert.deepEqual(await previewBtn.locator('mark.ch').allTextContents(), ['Ĭ', 'που']);
  assert.equal(await previewBtn.locator('.tag-warn').count(), 0);

  // Layout geometry: A & B stay 50/50 width; Neither spans full width below them; zero page overflow.
  const geom = await page.evaluate(() => {
    const a = document.querySelector('#choices section.span-active button[value="A"]').getBoundingClientRect();
    const b = document.querySelector('#choices section.span-active button[value="B"]').getBoundingClientRect();
    const n = document.querySelector('#choices section.span-active button.neither-preview').getBoundingClientRect();
    const doc = document.documentElement;
    return {
      aW: a.width, bW: b.width, nW: n.width,
      sameRowAB: Math.abs(a.top - b.top) < 2,
      belowAB: n.top >= a.bottom - 1,
      overflow: doc.scrollWidth > doc.clientWidth || doc.scrollHeight > doc.clientHeight,
    };
  });
  assert(Math.abs(geom.aW - geom.bW) <= 2, `A & B must stay 50/50 width (${geom.aW} vs ${geom.bW})`);
  assert(geom.nW > geom.aW * 1.8, `Neither preview must span full width (${geom.nW} vs A ${geom.aW})`);
  assert.equal(geom.sameRowAB, true, 'A & B stay on the same row');
  assert.equal(geom.belowAB, true, 'Neither preview renders below A & B');
  assert.equal(geom.overflow, false, 'Zero overflow with Neither preview active');

  // Full lines ▸ and Original markup ▸ both include Neither.
  await page.locator('#landMeta button', {hasText: 'Full lines'}).tap();
  await page.waitForFunction(() => document.getElementById('infoSheet').open);
  assert.match(await page.locator('#infoBody').textContent(), /Neither\s+QVANDOQVĬDEM/);
  await page.tap('#infoClose');

  await page.locator('#landMeta button', {hasText: 'Original markup'}).tap();
  await page.waitForFunction(() => document.getElementById('infoSheet').open);
  assert.match(await page.locator('#infoBody').textContent(), /Neither:\s*<hw>QVANDOQVĬDEM<\/hw>/);
  await page.tap('#infoClose');

  // Tapping the Neither preview card itself re-opens the editor sheet in landscape.
  await previewBtn.tap();
  await page.waitForFunction(() => document.getElementById('editorSheet').open);
  assert.equal(await page.locator('#sheetInput').inputValue(), combined);

  // Accidental typo surfaces out of `…` elision in A, B, and Neither!
  const typo = '<hw>QVANDOQVĬDEM</hw>. [<gr>ὅπου, ὁπηνίκα, ἐπειδήπερ</gr>] <i>Coniuctio cau-</i>';
  await page.locator('#sheetInput').fill(typo);
  await page.tap('#sheetDone');
  assert.deepEqual(await btnA.locator('mark.ch').allTextContents(), ['Ĭ', 'τε', 'n']);
  assert.deepEqual(await btnB.locator('mark.ch').allTextContents(), ['Ī', 'που', 'n']);
  assert.deepEqual(await previewBtn.locator('mark.diff').allTextContents(), ['QVANDOQVĬDEM', 'ὅπου', 'Coniuctio']);
  assert.equal(await previewBtn.locator('.elide').count(), 0);

  // Tag-sanity warning badge on unclosed / mismatched / malformed tags, absent on valid tags.
  await previewBtn.tap();
  await page.locator('#sheetInput').fill('<hw>QVANDOQVĬDEM</hw>. [<gr>ὅπου, ὁπηνίκα] <i>Coniunctio cau-</i>');
  await page.tap('#sheetDone');
  assert.equal(await previewBtn.locator('.tag-warn').textContent(), '⚠ Unclosed <gr>');

  await previewBtn.tap();
  await page.locator('#sheetInput').fill('<hw>QVANDOQVĬDEM</hw>. [<i><gr>ὅπου</i></gr>]');
  await page.tap('#sheetDone');
  assert.equal(await previewBtn.locator('.tag-warn').textContent(), '⚠ Unexpected </i>');

  await previewBtn.tap();
  await page.locator('#sheetInput').fill('<hw type="alt"><sic corr="QVANDOQVĬDEM">QVANDOQVĪDEM</sic></hw> <gap reason="damage"/>');
  await page.tap('#sheetDone');
  assert.equal(await previewBtn.locator('.tag-warn').count(), 0);

  // Blank Neither restores 2-way A/B diff and shows muted blank preview card; Full lines/Original markup omit Neither.
  await previewBtn.tap();
  await page.locator('#sheetInput').fill('');
  await page.tap('#sheetDone');
  assert.equal(await previewBtn.isVisible(), true);
  assert.equal(await previewBtn.evaluate(el => el.classList.contains('is-blank')), true);
  assert.match(await previewBtn.textContent(), /Neither \(blank — unknown reading\)/);
  assert.deepEqual(await btnA.locator('mark.ch').allTextContents(), ['Ĭ', 'τε']);
  assert.deepEqual(await btnB.locator('mark.ch').allTextContents(), ['Ī', 'που']);
  assert.equal(await btnA.locator('.elide').count(), 1);
  await page.locator('#landMeta button', {hasText: 'Original markup'}).tap();
  assert(!/Neither:/.test(await page.locator('#infoBody').textContent()), 'blank Neither omitted from Original markup');
  await page.tap('#infoClose');

  // Switching back to A hides Neither preview and restores 2-way diff immediately.
  await previewBtn.tap();
  await page.locator('#sheetInput').fill(typo);
  await page.tap('#sheetDone');
  assert.deepEqual(await btnA.locator('mark.ch').allTextContents(), ['Ĭ', 'τε', 'n']);
  await btnA.tap();
  assert.equal(await previewBtn.isVisible(), false);
  assert.deepEqual(await btnA.locator('mark.ch').allTextContents(), ['Ĭ', 'τε']);
  assert.equal(await btnA.locator('.elide').count(), 1);

  // Card 2 (plain A & B with NO `<`): Original markup ▸ is absent until Neither introduces `<`.
  await page.tap('#landNext');
  await page.locator('#position').filter({hasText: /^2\/3\b/}).waitFor();
  assert.equal(await page.locator('#landMeta button', {hasText: 'Original markup'}).count(), 0);
  await page.locator('#landActions button[data-land-choice="neither"]').tap();
  await page.locator('#sheetInput').fill('Fast. 6, 318 Et quae <i>puniceas</i> versat asella molas. Martial. 1, 4, 57');
  await page.tap('#sheetDone');
  await page.locator('#landMeta button', {hasText: 'Original markup'}).tap();
  assert.match(await page.locator('#infoBody').textContent(), /Neither:.*<i>puniceas<\/i>/);
  await page.tap('#infoClose');
  await page.locator('#choices section.span-active button[value=B]').tap();
  assert.equal(await page.locator('#landMeta button', {hasText: 'Original markup'}).count(), 0);

  assert.deepEqual(errors, []);
  await page.close();

  // --- Portrait tests (393x851): live updates, tap preview focuses textarea, details & multi-span ---
  const port = await browser.newPage({...devices['Pixel 5'], colorScheme: 'dark'});
  port.setDefaultTimeout(5000);
  const portErrors = [];
  port.on('pageerror', err => portErrors.push(err));
  port.on('console', msg => { if (msg.type() === 'error') portErrors.push(msg.text()); });
  await routeSynthetic(port);
  await port.goto(`${origin}?page=${synPacket.id}`);
  await port.locator('#position').filter({hasText: /^1\/3\b/}).waitFor();

  const pPrev = port.locator('#choices button.neither-preview');
  const pInput = port.locator('textarea[aria-label="Corrected reading"]');
  await port.locator('#choices button[value=neither]').tap();
  assert.equal(await pPrev.isVisible(), true);
  assert.equal(await pPrev.evaluate(el => el.classList.contains('is-blank')), true);

  // Live typing updates 3-way diff, preview card, tag warning, and portrait <details>.
  await pInput.fill(typo);
  assert.equal(await pPrev.evaluate(el => el.classList.contains('is-blank')), false);
  assert.deepEqual(await port.locator('#choices button[value=A] mark.ch').allTextContents(), ['Ĭ', 'τε', 'n']);
  assert.deepEqual(await pPrev.locator('mark.diff').allTextContents(), ['QVANDOQVĬDEM', 'ὅπου', 'Coniuctio']);
  await port.locator('#choices details summary', {hasText: 'Full lines'}).tap();
  assert.match(await port.locator('#choices details', {hasText: 'Full lines'}).textContent(), /Neither\s+QVANDOQVĬDEM/);
  await port.locator('#choices details summary', {hasText: 'Original markup'}).tap();
  assert.match(await port.locator('#choices details', {hasText: 'Original markup'}).textContent(), /Neither:\s*<hw>QVANDOQVĬDEM<\/hw>/);

  // Tapping preview card in portrait focuses the inline correction textarea.
  await port.evaluate(() => document.activeElement?.blur());
  await pPrev.tap();
  assert.equal(await port.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Corrected reading');

  // Card 2 (plain A/B) in portrait: Original markup <details> appears when Neither adds `<`.
  await port.tap('#next');
  await port.locator('#position').filter({hasText: /^2\/3\b/}).waitFor();
  assert.equal(await port.locator('#choices details summary', {hasText: 'Original markup'}).isVisible(), false);
  await port.locator('#choices button[value=neither]').tap();
  await port.locator('textarea[aria-label="Corrected reading"]').fill('<i>puniceas</i>');
  assert.equal(await port.locator('#choices details summary', {hasText: 'Original markup'}).isVisible(), true);

  // Card 3 (multi-span) in portrait: Neither on Span 2 affects only Span 2.
  await port.tap('#next');
  await port.locator('#position').filter({hasText: /^3\/3\b/}).waitFor();
  const secs = port.locator('#choices > section');
  await secs.nth(1).locator('button[value=neither]').tap();
  await secs.nth(1).locator('textarea[aria-label="Corrected reading"]').fill('<b>Varro');
  assert.equal(await secs.nth(0).locator('button.neither-preview').isVisible(), false);
  assert.equal(await secs.nth(1).locator('button.neither-preview').isVisible(), true);
  assert.equal(await secs.nth(1).locator('.tag-warn').textContent(), '⚠ Unclosed <b>');

  assert.deepEqual(portErrors, []);
  await port.close();
  console.log('Pixel 5 (Landscape + Portrait): Neither diff-highlighted spot-check preview, tag sanity, Full lines/Original markup, and multi-span passed');
}

(async () => {
  const browser = await chromium.launch({executablePath: chromium.executablePath()});
  try {
    await test(browser);
    await testDiffs(browser);
    await testTapTwiceAndDarkMode(browser);
    await testLandscape(browser);
    await testNeitherPreview(browser);
  } finally { await browser.close(); }
})();
