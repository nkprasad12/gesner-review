'use strict';
const $ = id => document.getElementById(id);
const fail = () => { $('error').textContent = 'Evidence unavailable. Reload or check that this page is still active.'; };

const THEME_KEY = 'gesner_theme';
const DARK_SCAN_KEY = 'gesner_dark_scan';
const THEME_CHOICES = new Set(['auto', 'light', 'dark']);
const DARK_SCAN_CHOICES = new Set(['invert', 'dim', 'original']);
const DARK_MEDIA = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const LANDSCAPE_MEDIA = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(orientation: landscape) and (max-height: 560px)') : null;
const isLandscape = () => !!LANDSCAPE_MEDIA?.matches;

function readPref(key, valid, fallback) {
  try {
    const val = localStorage.getItem(key);
    return valid.has(val) ? val : fallback;
  } catch { return fallback; }
}

function initDisplayPreferences() {
  let themePref = readPref(THEME_KEY, THEME_CHOICES, 'auto');
  let scanPref = readPref(DARK_SCAN_KEY, DARK_SCAN_CHOICES, 'invert');
  const root = document.documentElement;
  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  const themeMetas = [...document.querySelectorAll('meta[name="theme-color"]')].map(el => ({
    el,
    media: el.getAttribute('media'),
  }));

  function apply() {
    const effective = themePref === 'dark' || (themePref === 'auto' && !!DARK_MEDIA?.matches)
      ? 'dark' : 'light';
    const themeColor = effective === 'dark' ? '#121210' : '#f8f6ef';
    root.dataset.theme = effective;
    root.dataset.darkScan = scanPref;
    if (colorSchemeMeta) colorSchemeMeta.content = themePref === 'auto' ? 'dark light' : effective;
    for (const {el, media} of themeMetas) {
      el.content = themeColor;
      if (themePref === 'auto' && media) el.setAttribute('media', media);
      else el.removeAttribute('media');
    }
    for (const btn of document.querySelectorAll('#themeControl button[data-theme-choice]')) {
      btn.setAttribute('aria-pressed', btn.dataset.themeChoice === themePref);
    }
    for (const btn of document.querySelectorAll('#scanFilterControl button[data-scan-choice]')) {
      btn.setAttribute('aria-pressed', btn.dataset.scanChoice === scanPref);
    }
  }

  for (const btn of document.querySelectorAll('#themeControl button[data-theme-choice]')) {
    btn.onclick = () => {
      const choice = btn.dataset.themeChoice;
      if (!THEME_CHOICES.has(choice)) return;
      themePref = choice;
      try { localStorage.setItem(THEME_KEY, themePref); } catch { /* optional */ }
      apply();
    };
  }
  for (const btn of document.querySelectorAll('#scanFilterControl button[data-scan-choice]')) {
    btn.onclick = () => {
      const choice = btn.dataset.scanChoice;
      if (!DARK_SCAN_CHOICES.has(choice)) return;
      scanPref = choice;
      try { localStorage.setItem(DARK_SCAN_KEY, scanPref); } catch { /* optional */ }
      apply();
    };
  }
  DARK_MEDIA?.addEventListener?.('change', () => { if (themePref === 'auto') apply(); });
  apply();
}
initDisplayPreferences();
function enableBackdropDismiss(dialog, onDismiss) {
  if (!dialog) return;
  dialog.addEventListener('click', e => {
    if (e.target !== dialog || e.detail === 0) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
      dialog.close();
      onDismiss?.();
    }
  });
}
for (const id of ['preferences', 'infoSheet']) enableBackdropDismiss($(id));
function element(tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
}

// Preserve styles without inserting OCR as HTML. The source remains visible
// when two options differ only by markup, including editorial corrections.
function reading(raw) {
  const output = element('span');
  const stack = [output];
  for (const token of raw.split(/(<\/?(?:i|hw|gr|sic|b|sup)\b[^>]*>)/g)) {
    const tag = token.match(/^<(i|hw|gr|sic|b|sup)\b/);
    if (tag) {
      const span = element('span');
      span.className = 'ocr-' + tag[1];
      if (tag[1] === 'sic') {
        const corr = token.match(/\bcorr="([^"]*)"/);
        span.dataset.corr = corr ? corr[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&') : '';
      }
      stack.at(-1).append(span);
      stack.push(span);
    } else if (/^<\/(i|hw|gr|sic|b|sup)>$/.test(token)) {
      const closed = stack.length > 1 ? stack.pop() : null;
      if (closed && closed.className === 'ocr-sic') {
        // Show the editorial correction next to the printed form.
        const note = element('span', closed.dataset.corr ? `sic → ${closed.dataset.corr}` : 'sic');
        note.className = 'sic-note';
        closed.after(note);
      }
    } else stack.at(-1).append(token);
  }
  return output;
}

// Parse OCR markup into styled visible tokens, align options with token-level
// LCS, and highlight only differing hunks (with inner grapheme highlights for
// word substitutions and explicit cues for markup/style-only differences).
const TAG_RE = /(<\/?(?:i|hw|gr|sic|b|sup)\b[^>]*>|<[^<>]+\/>)/g;
const OPEN_TAG = /^<(i|hw|gr|sic|b|sup)\b/;
const CLOSE_TAG = /^<\/(i|hw|gr|sic|b|sup)>$/;
const MARKUP_TAGS = new Set(['i', 'hw', 'gr', 'sic', 'b', 'sup']);
const PUNCT_CHAR = /^[\p{P}\p{S}]$/u;

// Check balanced/valid OCR tags in user-edited readings.
function checkMarkupTags(raw) {
  if (!raw || (!raw.includes('<') && !raw.includes('>'))) return null;
  const stack = [];
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === '>') return 'Malformed tag';
    if (ch !== '<') { i++; continue; }
    const gt = raw.indexOf('>', i + 1);
    const nextLt = raw.indexOf('<', i + 1);
    if (gt === -1 || (nextLt !== -1 && nextLt < gt)) return 'Malformed tag';
    const tok = raw.slice(i, gt + 1);
    let m;
    if (/^<[a-z][a-z0-9]*(?:\s+[a-z][a-z0-9_-]*="[^"]*")*\s*\/>$/.test(tok)) {
      // Valid self-closing tag (e.g. <gap reason="damage"/>).
    } else if ((m = tok.match(/^<\/([a-z][a-z0-9]*)>$/))) {
      if (!stack.length || stack.at(-1) !== m[1]) return `Unexpected </${m[1]}>`;
      stack.pop();
    } else if ((m = tok.match(/^<([a-z][a-z0-9]*)(?:\s+[a-z][a-z0-9_-]*="[^"]*")*>$/))) {
      if (!MARKUP_TAGS.has(m[1])) return `Unknown <${m[1]}>`;
      stack.push(m[1]);
    } else {
      return 'Malformed tag';
    }
    i = gt + 1;
  }
  if (stack.length) return `Unclosed <${stack.at(-1)}>`;
  return null;
}
const STYLE_KEYS = ['sic', 'hw', 'i', 'b', 'sup', 'gr'];
const GRAPHEME_SEG = typeof Intl !== 'undefined' && Intl.Segmenter
  ? new Intl.Segmenter(undefined, {granularity: 'grapheme'}) : null;
const CONTEXT_WORDS = 2;

function decodeAttr(s) {
  return s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function graphemes(text) {
  const out = [];
  for (const piece of text.split(/(\[\?\])/g)) {
    if (!piece) continue;
    if (piece === '[?]') { out.push({text: piece, atomic: true}); continue; }
    const parts = GRAPHEME_SEG
      ? Array.from(GRAPHEME_SEG.segment(piece), s => s.segment)
      : (piece.match(/\P{M}\p{M}*/gu) || [...piece]);
    for (const g of parts) out.push({text: g, atomic: false});
  }
  return out;
}

function styleSig(s) {
  return [
    s.i ? 'i' : '',
    s.hw ? 'hw:' + s.hw : '',
    s.gr ? 'gr' : '',
    s.b ? 'b' : '',
    s.sup ? 'sup' : '',
    s.sic ? 'sic:' + s.sic.corr : '',
  ].join('|');
}

function makeToken(kind, atoms) {
  const text = atoms.map(a => a.text).join('');
  const sig = kind === 'space' ? '' : atoms.map(a => styleSig(a.styles)).join('\0');
  return {kind, text, atoms, sig};
}

function parseTokens(raw) {
  const stack = [];
  const atoms = [];
  let sicSeq = 0;
  const snapshot = () => {
    const s = {};
    for (const item of stack) s[item.tag] = item.value;
    return s;
  };
  for (const part of raw.split(TAG_RE)) {
    if (!part) continue;
    const open = part.match(OPEN_TAG);
    if (open) {
      const tag = open[1];
      let value = true;
      if (tag === 'hw') {
        const t = part.match(/\btype="([^"]*)"/);
        value = t ? decodeAttr(t[1]) : 'main';
      } else if (tag === 'sic') {
        const c = part.match(/\bcorr="([^"]*)"/);
        value = {id: ++sicSeq, corr: c ? decodeAttr(c[1]) : ''};
      }
      stack.push({tag, value});
    } else if (CLOSE_TAG.test(part)) {
      const name = part.slice(2, -1);
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tag === name) { stack.splice(i, 1); break; }
      }
    } else if (/^<[^<>]+\/>$/.test(part)) {
      atoms.push({text: part, styles: snapshot(), atomic: true});
    } else {
      const styles = snapshot();
      for (const g of graphemes(part)) atoms.push({text: g.text, styles, atomic: g.atomic});
    }
  }
  const toks = [];
  let i = 0;
  while (i < atoms.length) {
    if (!atoms[i].atomic && /^\s+$/.test(atoms[i].text)) {
      const start = i;
      while (i < atoms.length && !atoms[i].atomic && /^\s+$/.test(atoms[i].text)) i++;
      toks.push(makeToken('space', atoms.slice(start, i)));
      continue;
    }
    const start = i;
    while (i < atoms.length && (atoms[i].atomic || !/^\s+$/.test(atoms[i].text))) i++;
    const chunk = atoms.slice(start, i);
    let l = 0, r = chunk.length;
    while (l < r && !chunk[l].atomic && PUNCT_CHAR.test(chunk[l].text)) {
      toks.push(makeToken('punct', [chunk[l++]]));
    }
    const trailing = [];
    while (r > l && !chunk[r - 1].atomic && PUNCT_CHAR.test(chunk[r - 1].text)) {
      trailing.push(chunk[--r]);
    }
    if (l < r) toks.push(makeToken('word', chunk.slice(l, r)));
    for (let k = trailing.length - 1; k >= 0; k--) {
      toks.push(makeToken('punct', [trailing[k]]));
    }
  }
  return toks;
}

// Token-level LCS matching on visible text, with space-compaction so word
// splits/merges (e.g. "quodam" vs "quod iam") stay in one contiguous hunk.
function matchTokens(a, b) {
  const n = a.length, m = b.length;
  const dp = Array.from({length: n + 1}, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    const row = dp[i], next = dp[i + 1];
    for (let j = m - 1; j >= 0; j--) {
      row[j] = a[i].text === b[j].text ? next[j + 1] + 1 : Math.max(next[j], row[j + 1]);
    }
  }
  const pairs = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i].text === b[j].text && dp[i][j] === dp[i + 1][j + 1] + 1) pairs.push([i++, j++]);
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  for (let k = pairs.length - 1; k >= 0; k--) {
    const [pi, pj] = pairs[k];
    if (a[pi].kind !== 'space') continue;
    const [ni, nj] = k + 1 < pairs.length ? pairs[k + 1] : [n, m];
    if (ni === pi + 1 && nj > pj + 1 && b[nj - 1].kind === 'space' && b[nj - 1].text === b[pj].text) {
      pairs[k] = [pi, nj - 1];
    } else if (nj === pj + 1 && ni > pi + 1 && a[ni - 1].kind === 'space' && a[ni - 1].text === a[pi].text) {
      pairs[k] = [ni - 1, pj];
    }
  }
  return pairs;
}

// Align 2 (or 3+) tokenized options into [{type: 'same'|'style'|'text', slices}].
function alignAll(lists) {
  const n = lists.length;
  if (n === 2) {
    const [a, b] = lists;
    const pairs = matchTokens(a, b);
    const segs = [];
    let ai = 0, bi = 0;
    for (const [pi, pj] of pairs) {
      if (pi > ai || pj > bi) segs.push({type: 'text', slices: [a.slice(ai, pi), b.slice(bi, pj)]});
      const type = a[pi].sig === b[pj].sig ? 'same' : 'style';
      segs.push({type, slices: [[a[pi]], [b[pj]]]});
      ai = pi + 1;
      bi = pj + 1;
    }
    if (ai < a.length || bi < b.length) segs.push({type: 'text', slices: [a.slice(ai), b.slice(bi)]});
    return segs;
  }
  // Multi-option (3+): align each option against the reference with most shared tokens.
  let ref = 0, bestScore = -1;
  const cached = new Map();
  for (let r = 0; r < n; r++) {
    let score = 0;
    for (let k = 0; k < n; k++) {
      if (k === r) continue;
      const p = matchTokens(lists[r], lists[k]);
      cached.set(`${r}:${k}`, p);
      score += p.length;
    }
    if (score > bestScore) { bestScore = score; ref = r; }
  }
  const refToks = lists[ref];
  const R = refToks.length;
  // Map each option k onto ref positions and gaps.
  const matched = Array.from({length: n}, (_, k) => {
    const map = new Int32Array(R).fill(-1);
    if (k === ref) { for (let i = 0; i < R; i++) map[i] = i; }
    else for (const [ri, ki] of cached.get(`${ref}:${k}`)) map[ri] = ki;
    return map;
  });
  const segs = [];
  const pos = new Int32Array(n);
  let r = 0;
  while (r < R) {
    if (matched.every(m => m[r] >= 0)) {
      // Emit any insertion before synced ref position r.
      if (lists.some((_, k) => matched[k][r] > pos[k])) {
        const slices = lists.map((toks, k) => {
          const target = matched[k][r];
          const sl = toks.slice(pos[k], target);
          pos[k] = target;
          return sl;
        });
        segs.push({type: 'text', slices});
      }
      const slices = lists.map((toks, k) => [toks[pos[k]++]]);
      const sig0 = slices[0][0].sig;
      const type = slices.every(sl => sl[0].sig === sig0) ? 'same' : 'style';
      segs.push({type, slices});
      r++;
    } else {
      // Advance until every option re-syncs on a ref position (or reaches the end).
      let end = r + 1;
      while (end < R && !matched.every(m => m[end] >= 0)) end++;
      const slices = lists.map((toks, k) => {
        const stop = end < R ? matched[k][end] : toks.length;
        const sl = toks.slice(pos[k], stop);
        pos[k] = stop;
        return sl;
      });
      segs.push({type: 'text', slices});
      r = end;
    }
  }
  if (lists.some((toks, k) => pos[k] < toks.length)) {
    segs.push({type: 'text', slices: lists.map((toks, k) => toks.slice(pos[k]))});
  }
  return segs;
}

function tokenStyleVal(tok, key) {
  for (const a of tok.atoms) {
    if (a.styles[key]) return key === 'sic' ? a.styles.sic.corr : a.styles[key];
  }
  return '';
}

function diffStyleKeys(slices) {
  const keys = [];
  for (const key of STYLE_KEYS) {
    const vals = slices.map(sl => sl.map(t => t.atoms.map(a => {
      const v = a.styles[key];
      return v ? (key === 'sic' ? 'sic:' + v.corr : String(v)) : '';
    }).join(',')).join('\0'));
    if (vals.some(v => v !== vals[0])) keys.push(key);
  }
  return keys;
}

function baseFold(g) {
  return g.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
}

// Weighted edit alignment for inner grapheme diffs: diacritic/case-only changes
// cost 0.4 so PHILÓLOGIA vs PHILOLŎGIA aligns Ó↔O and O↔Ŏ rather than shifting L.
function diffGraphemes(atomsA, atomsB) {
  const n = atomsA.length, m = atomsB.length;
  const dp = Array.from({length: n + 1}, () => new Float32Array(m + 1));
  for (let i = 0; i <= n; i++) dp[i][m] = n - i;
  for (let j = 0; j <= m; j++) dp[n][j] = m - j;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const a = atomsA[i].text, b = atomsB[j].text;
      const sub = a === b ? 0 : (baseFold(a) === baseFold(b) ? 0.4 : 1);
      dp[i][j] = Math.min(dp[i + 1][j + 1] + sub, dp[i + 1][j] + 1, dp[i][j + 1] + 1);
    }
  }
  const changed = new Uint8Array(n);
  let i = 0, j = 0, exactMatches = 0;
  while (i < n || j < m) {
    if (i < n && j < m) {
      const a = atomsA[i].text, b = atomsB[j].text;
      const sub = a === b ? 0 : (baseFold(a) === baseFold(b) ? 0.4 : 1);
      if (Math.abs(dp[i][j] - (dp[i + 1][j + 1] + sub)) < 1e-4) {
        if (a === b) exactMatches++;
        else changed[i] = 1;
        i++; j++;
        continue;
      }
    }
    if (i < n && (j === m || dp[i + 1][j] <= dp[i][j + 1])) {
      changed[i] = 1;
      i++;
    } else {
      j++;
    }
  }
  return exactMatches > 0 ? changed : null;
}

function sicIds(tokens) {
  const ids = new Set();
  for (const t of tokens) for (const a of t.atoms) if (a.styles.sic) ids.add(a.styles.sic.id);
  return ids;
}

function classifyHunks(rawSegs) {
  // Annotate style segments with their differing style keys.
  const segs = rawSegs.map(seg => seg.type === 'style'
    ? {...seg, diffKeys: diffStyleKeys(seg.slices)}
    : {...seg, diffKeys: []});

  // Merge adjacent style segments with identical diffKeys, bridging intervening spaces.
  const merged = [];
  for (let i = 0; i < segs.length; i++) {
    const cur = segs[i];
    if (cur.type !== 'style') { merged.push(cur); continue; }
    const keySig = cur.diffKeys.join(',');
    const group = {type: 'style', diffKeys: cur.diffKeys, slices: cur.slices.map(s => [...s])};
    while (i + 1 < segs.length) {
      const next = segs[i + 1];
      if (next.type === 'style' && next.diffKeys.join(',') === keySig) {
        next.slices.forEach((s, k) => group.slices[k].push(...s));
        i++;
      } else if (
        next.type === 'same' && next.slices[0][0].kind === 'space' &&
        i + 2 < segs.length && segs[i + 2].type === 'style' && segs[i + 2].diffKeys.join(',') === keySig
      ) {
        next.slices.forEach((s, k) => group.slices[k].push(...s));
        segs[i + 2].slices.forEach((s, k) => group.slices[k].push(...s));
        i += 2;
      } else break;
    }
    merged.push(group);
  }

  // Punctuation trailing/leading a <sic> word diff (e.g. "<sic>Plant.</sic>" vs "Plaut.")
  // shares that <sic> span and shouldn't become a separate "no sic" badge.
  for (let i = 0; i < merged.length; i++) {
    const h = merged[i];
    if (h.type !== 'style' || h.diffKeys.length !== 1 || h.diffKeys[0] !== 'sic') continue;
    if (!h.slices[0].every(t => t.kind === 'punct' || t.kind === 'space')) continue;
    const neighbors = [merged[i - 1], merged[i + 1]].filter(n => n?.type === 'text');
    const shared = neighbors.some(nb => h.slices.some((sl, k) => {
      const a = sicIds(sl), b = sicIds(nb.slices[k]);
      for (const id of a) if (b.has(id)) return true;
      return false;
    }));
    if (shared) { h.type = 'same'; h.diffKeys = []; }
  }

  const hasText = merged.some(h => h.type === 'text');
  for (const h of merged) {
    if (h.type !== 'style') continue;
    const punctOnly = h.slices[0].every(t => t.kind === 'punct' || t.kind === 'space');
    const visualOnly = h.diffKeys.every(k => k !== 'sic' && k !== 'hw');
    if (hasText && punctOnly && visualOnly) h.type = 'incidental';
  }
  return {hunks: merged, hasText};
}

function isPrimary(h) { return h.type === 'text' || h.type === 'style'; }

// Compute which hunks are kept vs collapsed to "…" (~2 words of context per hunk).
function computeWindow(hunks) {
  const n = hunks.length;
  const keep = new Uint8Array(n);
  const primaries = [];
  for (let i = 0; i < n; i++) if (isPrimary(hunks[i])) { keep[i] = 1; primaries.push(i); }

  const isWord = i => hunks[i].slices[0].some(t => t.kind === 'word');
  const isPunct = i => hunks[i].slices[0].length > 0 && hunks[i].slices[0].every(t => t.kind === 'punct');
  const isSpace = i => hunks[i].slices[0].length > 0 && hunks[i].slices[0].every(t => t.kind === 'space');
  const textLen = (from, to) => {
    let len = 0;
    for (let i = from; i < to; i++) len += hunks[i].slices[0].reduce((s, t) => s + t.text.length, 0);
    return len;
  };
  const wordCount = (from, to) => {
    let w = 0;
    for (let i = from; i < to; i++) if (isWord(i)) w++;
    return w;
  };

  for (const p of primaries) {
    // Expand left up to CONTEXT_WORDS words (+ leading punct attached to the outermost word).
    let words = 0, i = p - 1;
    while (i >= 0 && !isPrimary(hunks[i])) {
      if (isWord(i)) {
        words++;
        keep[i] = 1;
        if (words >= CONTEXT_WORDS) {
          while (i - 1 >= 0 && isPunct(i - 1) && !isPrimary(hunks[i - 1])) keep[--i] = 1;
          break;
        }
      } else if (words < CONTEXT_WORDS) {
        keep[i] = 1;
      }
      i--;
    }
    // Expand right up to CONTEXT_WORDS words (+ trailing punct attached to the outermost word).
    words = 0; i = p + 1;
    while (i < n && !isPrimary(hunks[i])) {
      if (isWord(i)) {
        words++;
        keep[i] = 1;
        if (words >= CONTEXT_WORDS) {
          while (i + 1 < n && isPunct(i + 1) && !isPrimary(hunks[i + 1])) keep[++i] = 1;
          break;
        }
      } else if (words < CONTEXT_WORDS) {
        keep[i] = 1;
      }
      i++;
    }
  }

  // Never split a <sic> span across an elision boundary.
  let changed = true;
  while (changed) {
    changed = false;
    for (let k = 0; k < hunks[0].slices.length; k++) {
      const keptSics = new Set();
      for (let i = 0; i < n; i++) if (keep[i]) for (const id of sicIds(hunks[i].slices[k])) keptSics.add(id);
      if (!keptSics.size) continue;
      for (let i = 0; i < n; i++) {
        if (keep[i]) continue;
        for (const id of sicIds(hunks[i].slices[k])) {
          if (keptSics.has(id)) { keep[i] = 1; changed = true; break; }
        }
      }
    }
  }

  // Don't replace tiny 1-word stubs with "…".
  let i = 0;
  while (i < n) {
    if (keep[i]) { i++; continue; }
    let j = i;
    while (j < n && !keep[j]) j++;
    if (wordCount(i, j) < 2 && textLen(i, j) < 12) {
      for (let k = i; k < j; k++) keep[k] = 1;
    }
    i = j;
  }

  // Drop dangling spaces directly adjacent to an elision gap.
  for (let k = 0; k < n; k++) {
    if (!keep[k] || isPrimary(hunks[k]) || !isSpace(k)) continue;
    const leftGap = k > 0 && !keep[k - 1];
    const rightGap = k + 1 < n && !keep[k + 1];
    if (leftGap || rightGap) keep[k] = 0;
  }

  return keep;
}

function styleCueFor(hunk, optIndex) {
  const toks = hunk.slices[optIndex];
  const nonSpace = toks.filter(t => t.kind !== 'space');
  const has = key => nonSpace.some(t => tokenStyleVal(t, key));
  const hwVal = nonSpace.map(t => tokenStyleVal(t, 'hw')).find(Boolean) || '';
  const labels = [];
  let tone = 'plain';
  for (const key of hunk.diffKeys) {
    if (key === 'sic' && has('sic')) { tone = 'sic'; }
    else if (key === 'hw' && hwVal) { labels.push(hwVal === 'alt' ? 'alt hw' : 'hw'); tone = 'hw'; }
    else if (key === 'i' && has('i')) { labels.push('ital'); tone = 'ital'; }
    else if (key === 'b' && has('b')) { labels.push('bold'); tone = 'hw'; }
    else if (key === 'sup' && has('sup')) { labels.push('sup'); tone = 'gr'; }
    else if (key === 'gr' && has('gr')) { labels.push('gr'); tone = 'gr'; }
  }
  if (!labels.length && tone !== 'sic') {
    if (hunk.diffKeys.length === 1) {
      const k = hunk.diffKeys[0];
      labels.push(k === 'i' ? 'rom' : k === 'sic' ? 'no sic' : k === 'gr' ? 'no gr' : 'plain');
      if (k === 'i') tone = 'rom';
    } else {
      labels.push('plain');
    }
  }
  return {label: labels.join(' '), tone};
}

function styleClasses(styles) {
  const cls = [];
  if (styles.i) cls.push('ocr-i');
  if (styles.hw) cls.push('ocr-hw');
  if (styles.gr) cls.push('ocr-gr');
  if (styles.b) cls.push('ocr-b');
  if (styles.sup) cls.push('ocr-sup');
  if (styles.sic) cls.push('ocr-sic');
  return cls.join(' ');
}

function sicChip(sic) {
  const note = element('span', sic.corr ? `sic → ${sic.corr}` : 'sic');
  note.className = 'sic-note';
  return note;
}

function renderAtomList(container, atoms, changedFlags, lastSicAtom) {
  let i = 0;
  let trailingSic = null;
  while (i < atoms.length) {
    const ch = changedFlags ? !!changedFlags[i] : false;
    const cls = styleClasses(atoms[i].styles);
    const sic = atoms[i].styles.sic || null;
    let text = '';
    let closeSic = null;
    while (i < atoms.length) {
      const a = atoms[i];
      if ((changedFlags ? !!changedFlags[i] : false) !== ch) break;
      if (styleClasses(a.styles) !== cls) break;
      if ((a.styles.sic?.id || 0) !== (sic?.id || 0)) break;
      text += a.text;
      if (sic && lastSicAtom.get(sic.id) === a) {
        closeSic = sic;
        i++;
        break;
      }
      i++;
    }
    let node = document.createTextNode(text);
    if (cls) {
      const span = element('span');
      span.className = cls;
      span.append(node);
      node = span;
    }
    if (ch) {
      const mark = element('mark');
      mark.className = 'ch';
      mark.append(node);
      node = mark;
    }
    container.append(node);
    if (closeSic) {
      if (i < atoms.length) container.append(sicChip(closeSic));
      else trailingSic = closeSic;
    }
  }
  return trailingSic;
}

function diffViews(texts) {
  if (texts.every(t => t === texts[0])) return null;
  const lists = texts.map(parseTokens);
  const {hunks, hasText} = classifyHunks(alignAll(lists));
  const hasPrimary = hunks.some(isPrimary);
  if (!hasPrimary) {
    // Only whitespace-tag boundaries differ; fall back cleanly.
    return {views: texts.map(reading), compact: false, styleOnly: true};
  }
  const keep = computeWindow(hunks);
  const compact = keep.some(k => !k);
  const styleOnly = !hasText;

  const views = texts.map((_, optIndex) => {
    // Record the last kept atom of each <sic> span so its chip prints once, cleanly after </mark>.
    const lastSicAtom = new Map();
    for (let i = 0; i < hunks.length; i++) {
      if (!keep[i]) continue;
      for (const tok of hunks[i].slices[optIndex]) {
        for (const a of tok.atoms) if (a.styles.sic) lastSicAtom.set(a.styles.sic.id, a);
      }
    }

    const view = element('span');
    let inGap = false;
    for (let i = 0; i < hunks.length; i++) {
      if (!keep[i]) {
        if (!inGap) {
          const elide = element('span', view.childNodes.length ? ' … ' : '… ');
          elide.className = 'elide';
          view.append(elide);
          inGap = true;
        }
        continue;
      }
      inGap = false;
      const h = hunks[i];
      const toks = h.slices[optIndex];
      if (h.type === 'same' || h.type === 'incidental') {
        const trailingSic = renderAtomList(view, toks.flatMap(t => t.atoms), null, lastSicAtom);
        if (trailingSic) view.append(sicChip(trailingSic));
      } else if (h.type === 'style') {
        const mark = element('mark');
        const {label, tone} = styleCueFor(h, optIndex);
        const rawText = toks.map(t => t.text).join('');
        mark.className = `diff style-diff style-${tone}` + (rawText.length <= 12 ? ' short' : '');
        const trailingSic = renderAtomList(mark, toks.flatMap(t => t.atoms), null, lastSicAtom);
        if (label) {
          const cue = element('span', label);
          cue.className = `style-cue cue-${tone}`;
          mark.append(cue);
        }
        view.append(mark);
        if (trailingSic) view.append(sicChip(trailingSic));
      } else {
        // Text diff hunk.
        const hasNonSpace = toks.some(t => t.kind !== 'space');
        if (!toks.length) {
          const mark = element('mark', '(omitted)');
          mark.className = 'diff omit';
          view.append(mark);
        } else if (!hasNonSpace) {
          const rawSpace = toks.map(t => t.text).join('');
          const mark = element('mark', '␣'.repeat(Math.max(1, rawSpace.length)));
          mark.className = 'diff space';
          view.append(mark);
        } else {
          // Keep outer spaces outside the yellow highlight on multi-token hunks.
          let start = 0, end = toks.length;
          while (start < end && toks[start].kind === 'space') start++;
          while (end > start && toks[end - 1].kind === 'space') end--;
          if (start > 0) {
            const leadSic = renderAtomList(view, toks.slice(0, start).flatMap(t => t.atoms), null, lastSicAtom);
            if (leadSic) view.append(sicChip(leadSic));
          }
          const core = toks.slice(start, end);
          const mark = element('mark');
          // Inner grapheme highlight for 1-to-1 substituted words.
          let charFlags = null;
          if (core.length === 1 && core[0].kind === 'word' && h.slices.every(sl => {
            const c = sl.filter(t => t.kind !== 'space');
            return c.length === 1 && c[0].kind === 'word';
          })) {
            for (const sl of h.slices) {
              const peer = sl.find(t => t.kind === 'word');
              if (!peer || peer.text === core[0].text) continue;
              const flags = diffGraphemes(core[0].atoms, peer.atoms);
              if (!flags) continue;
              if (!charFlags) charFlags = flags;
              else for (let k = 0; k < charFlags.length; k++) charFlags[k] |= flags[k];
            }
          }
          mark.className = charFlags ? 'diff' : 'diff all';
          const trailingSic = renderAtomList(mark, core.flatMap(t => t.atoms), charFlags, lastSicAtom);
          view.append(mark);
          if (trailingSic) view.append(sicChip(trailingSic));
          if (end < toks.length) {
            const afterSic = renderAtomList(view, toks.slice(end).flatMap(t => t.atoms), null, lastSicAtom);
            if (afterSic) view.append(sicChip(afterSic));
          }
        }
      }
    }
    if (inGap && view.lastChild?.className === 'elide') view.lastChild.textContent = ' …';
    return view;
  });
  return {views, compact, styleOnly};
}

async function load(url) {
  const response = await fetch(url, {cache: 'no-store'});
  if (!response.ok) throw Error('Packet unavailable');
  return response.json();
}
async function start() {
  const settings = setupSettings();
  const pages = await load('packets/index.json');
  const page = new URLSearchParams(location.search).get('page');
  if (!page) {
    $('landing').hidden = false;
    $('position').textContent = pages.length ? 'Progress saves automatically on this device.' : 'No active pages.';
    for (const {id, count} of pages) {
      const link = element('a', `${id} · ${count} cards →`);
      link.href = '?page=' + encodeURIComponent(id);
      $('pages').append(link);
    }
    return;
  }
  if (!pages.some(p => p.id === page)) return fail();
  const folder = `packets/${page}/`;
  const packet = await load(folder + 'packet.json');
  const {id, cards, columns, storage_key} = packet;
  if (id !== page) return fail();
  // Fold position, question and progress into one slim header bar.
  document.body.classList.add('reviewing');
  const bar = document.querySelector('body > header');
  bar.insertBefore($('position'), $('landTools'));
  bar.insertBefore($('question'), $('landTools'));
  bar.append($('progress'));
  $('settings').textContent = '⚙';
  let state = {};
  try { state = JSON.parse(localStorage.getItem(storage_key)) || {}; }
  catch { $('error').textContent = 'Browser storage unavailable.'; }
  const model = reviewModel(packet, state);
  const transfers = setupTransfers(id, model.exportAnswers, settings);
  let index = Math.max(0, cards.findIndex(card => !model.complete(card)));
  let landZoom = false;
  let activeSpan = 0;
  let partControllers = [];
  let sheetState = null;

  // Packet coordinates are vertical pixel ranges in the original column.
  function mark(frame, [top, bottom], [start, end]) {
    const marker = frame.querySelector('.marker');
    marker.style.top = `${100 * (top - start) / (end - start)}%`;
    marker.style.height = `${100 * (bottom - top) / (end - start)}%`;
  }

  function setLandZoom(active) {
    const card = cards[index];
    const next = !!active && !!card?.detail;
    if (next && !$('context').hidden) toggleContext(false);
    landZoom = next;
    document.body.classList.toggle('land-zoom', landZoom);
    $('landZoom').setAttribute('aria-pressed', landZoom);
    $('landZoom').textContent = landZoom ? 'Zoom ✓' : 'Zoom';
  }

  function toggleContext(expanded) {
    const card = cards[index];
    const open = !!expanded && !!card;
    if (open && landZoom) setLandZoom(false);
    $('contextWrap').hidden = !open;
    $('context').hidden = !open;
    document.body.classList.toggle('land-context', open);
    $('more').setAttribute('aria-expanded', open);
    $('more').textContent = open ? 'Less context' : 'More context';
    $('landContext').setAttribute('aria-expanded', open);
    $('landContext').setAttribute('aria-pressed', open);
    $('landContext').textContent = open ? 'Context ✓' : 'Context';
    if (!open) return;
    const {context, targetY, column, line} = card;
    $('contextLabel').textContent = `7-line context · ${column}`;
    $('contextLine').textContent = `Line ${line}`;
    mark($('context'), targetY, context.boundsY);
    $('excerpt').onerror = fail;
    $('excerpt').src = folder + context.image;
  }
  $('more').onclick = () => toggleContext($('context').hidden);
  $('landContext').onclick = () => toggleContext($('context').hidden);
  $('landZoom').onclick = () => setLandZoom(!landZoom);
  const toggleScanZoom = () => {
    if (isLandscape() && cards[index]?.detail) setLandZoom(!landZoom);
  };
  $('zoom').onclick = toggleScanZoom;
  $('detailFrame').onclick = toggleScanZoom;
  $('viewport').append(document.querySelector('body > footer').cloneNode(true));
  $('openColumn').onclick = () => {
    const {line, targetY} = cards[index];
    const column = columns[cards[index].column];
    $('columnTitle').textContent = `${cards[index].column} · Line ${line}`;
    $('columnError').textContent = '';
    mark($('full'), targetY, [0, column.height]);
    $('columnView').showModal();
    const image = $('columnScan');
    const viewport = $('viewport');
    function center() {
      viewport.scrollTop = image.height * (targetY[0] + targetY[1]) / (2 * column.height)
        - viewport.clientHeight / 2;
    }
    if (image.naturalWidth && image.getAttribute('src') === folder + column.image) center();
    else {
      image.onload = center;
      image.onerror = () => { $('columnError').textContent = 'Column unavailable. Close and try again.'; };
      image.src = folder + column.image;
    }
  };
  $('landColumn').onclick = () => $('openColumn').click();
  $('closeColumn').onclick = () => $('columnView').close();
  $('infoClose').onclick = () => $('infoSheet').close();

  function openInfoSheet(title, buildBody) {
    $('infoTitle').textContent = title;
    $('infoBody').replaceChildren();
    buildBody($('infoBody'));
    $('infoSheet').showModal();
  }

  function findNextUnansweredSpan(card, fromIndex) {
    if (!card?.segments) return -1;
    const total = card.segments.length;
    for (let offset = 1; offset < total; offset++) {
      const idx = (fromIndex + offset) % total;
      const span = card.segments[idx];
      if (!span.allowed.includes(model.answer(card, span).choice)) return idx;
    }
    return -1;
  }

  function renderEditorSheet() {
    const card = cards[index];
    if (!sheetState || !card) return;
    const ctrl = partControllers[sheetState.partIndex];
    if (!ctrl) return;
    const isNeither = sheetState.mode === 'neither';
    const spanTag = card.segments ? ` · Span ${sheetState.partIndex + 1}` : '';
    $('sheetTitle').textContent = isNeither ? `Neither · Exact reading${spanTag}` : `Public note${spanTag}`;
    $('sheetLoc').textContent = `${card.column}:${card.line}`;
    const hasDetail = !!card.detail;
    $('sheetZoom').hidden = !hasDetail;
    const zoomed = hasDetail && sheetState.zoomed;
    $('sheetZoom').setAttribute('aria-pressed', zoomed);
    $('sheetZoom').textContent = zoomed ? 'Zoom ✓' : 'Zoom';
    const scanImg = $('sheetScan');
    scanImg.classList.toggle('sheet-zoomed', zoomed);
    const targetSrc = folder + (zoomed ? card.detail : card.image);
    if (scanImg.getAttribute('src') !== targetSrc) scanImg.src = targetSrc;
    const canSwitch = ctrl.entry.choice === 'neither';
    $('sheetMode').hidden = !canSwitch;
    if (canSwitch) $('sheetMode').textContent = isNeither ? 'Add note' : 'Exact reading';

    const ta = $('sheetInput');
    ta.value = isNeither ? (ctrl.entry.corrected_text || '') : (ctrl.entry.note || '');
    ta.placeholder = isNeither ? 'Type exact reading (leave blank if unknown)' : 'Optional public note';
    ta.setAttribute('aria-label', isNeither ? 'Corrected reading' : 'Optional public note');

    const fromWrap = $('sheetFrom');
    fromWrap.replaceChildren();
    fromWrap.hidden = !isNeither || !ctrl.keys.length;
    if (isNeither && ctrl.keys.length) {
      for (const k of ctrl.keys) {
        const text = ctrl.part.options[k];
        const b = element('button', 'Start from ' + k);
        b.type = 'button';
        if (ta.value === text) b.classList.add('picked');
        b.onclick = () => {
          ta.value = text;
          ctrl.setCorrectedText(text);
          for (const sib of fromWrap.children) sib.classList.toggle('picked', sib === b);
          ta.focus();
        };
        fromWrap.append(b);
      }
    }
    $('sheetHint').textContent = isNeither
      ? 'Leave blank if reading is unknown (saves as Neither)'
      : 'Optional public note included in exported answers';
  }

  function openEditorSheet(mode, partIndex, opts = {}) {
    const card = cards[index];
    const ctrl = partControllers[partIndex];
    if (!card || !ctrl) return;
    const openedInNeither = mode === 'neither';
    const prevChoice = 'prevChoice' in opts ? opts.prevChoice : ctrl.entry.choice;
    const prevWasNeither = 'prevWasNeither' in opts ? opts.prevWasNeither : prevChoice === 'neither';
    sheetState = {
      mode,
      partIndex,
      ctrl,
      zoomed: landZoom && !!card.detail,
      openedInNeither,
      prevChoice,
      prevWasNeither,
      committedByDone: false,
    };
    renderEditorSheet();
    if (!$('editorSheet').open) $('editorSheet').showModal();
    $('sheetInput').focus();
  }

  $('sheetInput').oninput = () => {
    if (!sheetState) return;
    const ctrl = partControllers[sheetState.partIndex];
    if (!ctrl) return;
    if (sheetState.mode === 'neither') ctrl.setCorrectedText($('sheetInput').value);
    else ctrl.setNote($('sheetInput').value);
  };
  function toggleSheetZoom() {
    if (!sheetState || !cards[index]?.detail) return;
    sheetState.zoomed = !sheetState.zoomed;
    renderEditorSheet();
    $('sheetInput').focus();
  }
  $('sheetZoom').onclick = toggleSheetZoom;
  $('sheetScanFrame').onclick = toggleSheetZoom;
  $('sheetMode').onclick = () => {
    if (!sheetState) return;
    sheetState.mode = sheetState.mode === 'neither' ? 'note' : 'neither';
    renderEditorSheet();
    $('sheetInput').focus();
  };
  function finalizeEditorSheet() {
    const st = sheetState;
    if (!st) return;
    sheetState = null;
    $('sheetFrom').replaceChildren();
    $('sheetInput').removeAttribute('aria-label');
    if (st.openedInNeither && !st.committedByDone && !st.prevWasNeither) {
      if (st.ctrl && !(st.ctrl.entry.corrected_text || '').trim()) {
        st.ctrl.revertChoice(st.prevChoice);
        return;
      }
    }
    updateLandscapeChrome();
  }
  function closeEditorSheet() {
    if ($('editorSheet').open) $('editorSheet').close();
    finalizeEditorSheet();
  }
  enableBackdropDismiss($('editorSheet'), finalizeEditorSheet);
  $('editorSheet').addEventListener('cancel', finalizeEditorSheet);
  $('editorSheet').onclose = finalizeEditorSheet;
  $('sheetDone').onclick = () => {
    if (sheetState) sheetState.committedByDone = true;
    closeEditorSheet();
  };

  function renderSpanBar() {
    const card = cards[index];
    const barEl = $('spanBar');
    if (!card?.segments) { barEl.hidden = true; return; }
    barEl.hidden = false;
    const tabs = $('spanTabs');
    tabs.replaceChildren();
    const total = card.segments.length;
    card.segments.forEach((span, i) => {
      const answered = span.allowed.includes(model.answer(card, span).choice);
      const active = i === activeSpan;
      const btn = element('button');
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', active);
      btn.className = 'span-tab' + (active ? ' active' : '') + (answered ? ' done' : '');
      if (active) {
        const dot = element('span');
        dot.className = 'span-dot';
        btn.append(dot, `Span ${i + 1} of ${total}${answered ? ' ✓' : ''}`);
      } else {
        btn.textContent = answered ? `${i + 1} ✓` : String(i + 1);
      }
      btn.onclick = () => setActiveSpan(i);
      tabs.append(btn);
    });
    const prev = $('spanPreview');
    prev.replaceChildren();
    const appendPiece = nodeOrText => {
      if (!nodeOrText) return;
      if (prev.childNodes.length) prev.append(' ');
      prev.append(nodeOrText);
    };
    if (card.gaps?.[0]) appendPiece(card.gaps[0]);
    card.segments.forEach((part, i) => {
      const {choice, corrected_text, note} = model.answer(card, part);
      const answered = part.allowed.includes(choice);
      if (answered) {
        let text = '[?]';
        if (['A', 'B', 'C'].includes(choice)) text = part.plain_options?.[choice] ?? part.options[choice];
        else if (choice === 'neither') text = corrected_text?.trim() || note?.trim() || '[neither]';
        else if (choice === 'cant_tell') text = "[can't tell]";
        else if (choice === 'line_shift') text = part.plain_options?.A || part.plain_options?.B || '[line shift]';
        const sp = element('span', text);
        sp.className = 'sp-answered';
        appendPiece(sp);
      } else {
        const slot = element('span', '[?]');
        slot.className = 'sp-slot ' + (i === activeSpan ? 'current' : 'pending');
        appendPiece(slot);
      }
      if (card.gaps?.[i + 1]) appendPiece(card.gaps[i + 1]);
    });
  }

  function updateLandscapeChrome() {
    const card = cards[index];
    if (!card || !isLandscape()) {
      $('landMeta').replaceChildren();
      $('landActions').replaceChildren();
      $('spanTabs').replaceChildren();
      $('spanPreview').replaceChildren();
      return;
    }
    renderSpanBar();
    const ctrl = partControllers[activeSpan];
    const answeredCards = cards.filter(model.complete).length;

    const meta = $('landMeta');
    meta.replaceChildren();
    if (ctrl?.hasFullLines) {
      const btn = element('button', 'Full lines ▸');
      btn.type = 'button';
      btn.onclick = () => openInfoSheet('Full lines', body => {
        for (const k of ctrl.keys) {
          const line = element('p');
          line.append(element('b', k + ' '), reading(ctrl.part.options[k]));
          body.append(line);
        }
        if (ctrl.entry.choice === 'neither' && (ctrl.entry.corrected_text || '').trim()) {
          const line = element('p');
          line.append(element('b', 'Neither '), reading(ctrl.entry.corrected_text));
          body.append(line);
        }
      });
      meta.append(btn);
    }
    if (ctrl?.raw?.length) {
      const btn = element('button', 'Original markup ▸');
      btn.type = 'button';
      btn.onclick = () => openInfoSheet('Original markup', body => {
        for (const [label, value] of ctrl.raw) {
          const line = element('p', `${label}: ${value}`);
          line.className = 'raw-line';
          body.append(line);
        }
      });
      meta.append(btn);
    }
    const spacer = element('span');
    spacer.className = 'meta-spacer';
    meta.append(spacer);
    if (answeredCards === cards.length) {
      const finBtn = element('button', 'Finish ✓');
      finBtn.type = 'button';
      finBtn.className = 'meta-finish meta-global';
      finBtn.onclick = jump;
      meta.append(finBtn);
    } else {
      const jumpBtn = element('button', 'Next unanswered');
      jumpBtn.type = 'button';
      jumpBtn.className = 'meta-global';
      jumpBtn.onclick = jump;
      meta.append(jumpBtn);
    }
    const draftBtn = element('button', 'Save draft');
    draftBtn.type = 'button';
    draftBtn.className = 'meta-global';
    draftBtn.onclick = () => $('draft').click();
    meta.append(draftBtn);

    const actions = $('landActions');
    actions.replaceChildren();
    if (ctrl) {
      const noteBtn = element('button', 'Note');
      noteBtn.type = 'button';
      noteBtn.dataset.action = 'note';
      if (ctrl.hasNote()) noteBtn.classList.add('has-note');
      noteBtn.onclick = () => openEditorSheet('note', activeSpan);
      actions.append(noteBtn);

      if (ctrl.part.allowed.includes('line_shift')) {
        const lsBtn = element('button', 'Line shift');
        lsBtn.type = 'button';
        lsBtn.dataset.landChoice = 'line_shift';
        lsBtn.setAttribute('aria-pressed', ctrl.entry.choice === 'line_shift');
        lsBtn.onclick = () => ctrl.choose('line_shift');
        actions.append(lsBtn);
      }
      if (ctrl.part.allowed.includes('cant_tell')) {
        const ctBtn = element('button', 'Can’t tell');
        ctBtn.type = 'button';
        ctBtn.dataset.landChoice = 'cant_tell';
        ctBtn.setAttribute('aria-pressed', ctrl.entry.choice === 'cant_tell');
        ctBtn.onclick = () => ctrl.choose('cant_tell');
        actions.append(ctBtn);
      }
      if (ctrl.part.allowed.includes('neither')) {
        const nBtn = element('button', 'Neither');
        nBtn.type = 'button';
        nBtn.dataset.landChoice = 'neither';
        nBtn.setAttribute('aria-pressed', ctrl.entry.choice === 'neither');
        nBtn.onclick = () => {
          const prevChoice = ctrl.entry.choice;
          const prevWasNeither = prevChoice === 'neither';
          if (!prevWasNeither) ctrl.choose('neither');
          openEditorSheet('neither', activeSpan, {prevChoice, prevWasNeither});
        };
        actions.append(nBtn);
      }
    }

    $('landBack').disabled = index === 0;
    $('landNext').disabled = false;
    const activePart = card.segments ? card.segments[activeSpan] : card;
    const activeAnswered = activePart.allowed.includes(model.answer(card, activePart).choice);
    const nextSpan = card.segments ? findNextUnansweredSpan(card, activeSpan) : -1;
    if (card.segments && activeAnswered && nextSpan !== -1) {
      $('landNext').textContent = 'Next span →';
    } else if (model.complete(card)) {
      $('landNext').textContent = index + 1 === cards.length ? 'Finish' : 'Next';
    } else {
      $('landNext').textContent = 'Skip';
    }
  }

  function setActiveSpan(n) {
    const card = cards[index];
    if (!card) return;
    const total = card.segments ? card.segments.length : 1;
    activeSpan = Math.max(0, Math.min(n, total - 1));
    const sections = $('choices').querySelectorAll(':scope > section');
    sections.forEach((sec, idx) => sec.classList.toggle('span-active', idx === activeSpan));
    updateLandscapeChrome();
  }

  LANDSCAPE_MEDIA?.addEventListener?.('change', () => {
    if (!isLandscape()) {
      closeEditorSheet();
      if ($('infoSheet').open) $('infoSheet').close();
    }
    updateLandscapeChrome();
  });

  function progress() {
    const answered = cards.filter(model.complete).length;
    $('progress').max = cards.length;
    $('progress').value = answered;
    $('position').textContent = index === cards.length ? `${id} · ${answered} cards reviewed` :
      `${index + 1}/${cards.length} · ${answered} ✓`;
    $('jump').disabled = answered === cards.length;
    $('finishReview').disabled = answered !== cards.length;
    const card = cards[index];
    if (!card) return;
    $('next').textContent = model.complete(card) ? (index + 1 === cards.length ? 'Finish' : 'Next') : 'Skip';
    if (card.segments) $('preview').textContent = 'Assembled: ' + model.preview(card);
    updateLandscapeChrome();
  }

  function decision(card, part, n) {
    const box = element('section');
    box.dataset.spanIndex = String(n);
    if (card.segments) box.append(element('h3', `Span ${n + 1} of ${card.segments.length}`));
    if (part.ligature_hint) {
      const hint = element('small', 'Check ligature: ' + part.ligature_hint);
      hint.className = 'ligature-hint';
      box.append(hint);
    }
    const entry = {...model.answer(card, part)};
    function save() {
      transfers.invalidate();
      $('receipt').replaceChildren();
      try { model.save(part, entry); }
      catch { $('error').textContent = 'Not saved on device. Keep this tab open and save a draft.'; }
      progress();
    }
    const correction = element('div');
    correction.className = 'correction-box';
    const input = element('textarea');
    input.setAttribute('aria-label', 'Corrected reading');
    input.placeholder = 'Leave blank if the reading is unknown';
    input.spellcheck = false;
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('autocapitalize', 'off');
    input.value = entry.corrected_text || '';
    input.oninput = () => { entry.corrected_text = input.value; syncNeitherView(); save(); };
    correction.append(input);
    correction.hidden = entry.choice !== 'neither';
    const controls = [];
    const mainChoices = element('div');
    mainChoices.className = 'main-choices';
    const minor = element('div');
    minor.className = 'minor';
    const keys = ['A','B','C'].filter(k => part.options?.[k] !== undefined);
    mainChoices.style.setProperty('--choice-cols', String(Math.max(1, keys.length)));
    const baseDiff = keys.length > 1 ? diffViews(keys.map(k => part.options[k])) : null;
    const baseRaw = Object.entries(part.options || {}).filter(([key, val]) => ['A','B','C'].includes(key) && val.includes('<'));
    let activeDiff = baseDiff;
    let activeRaw = baseRaw;
    const optionButtons = new Map();
    const labels = {neither: 'Neither', cant_tell: 'Can’t tell', line_shift: 'Same text, different breaks', agreed_ok: 'Correct', agreed_error: 'Shared error'};
    const primaryMinor = new Set(['agreed_ok', 'agreed_error', 'real_error', 'false_alarm']);

    function choose(value) {
      if (entry.choice === value) {
        if (value === 'neither') {
          if (isLandscape()) { openEditorSheet('neither', n, {prevChoice: 'neither', prevWasNeither: true}); return; }
          correction.hidden = false;
          input.focus();
          return;
        }
        if (card.segments) {
          const nextUnanswered = findNextUnansweredSpan(card, n);
          if (nextUnanswered !== -1) {
            if (isLandscape()) {
              setActiveSpan(nextUnanswered);
            } else {
              const target = $('choices').querySelectorAll(':scope > section')[nextUnanswered];
              target?.scrollIntoView({behavior: 'smooth', block: 'center'});
            }
            return;
          }
        }
        advance();
        return;
      }
      entry.choice = value;
      for (const b of controls) b.setAttribute('aria-pressed', entry.choice === b.value);
      correction.hidden = entry.choice !== 'neither';
      syncNeitherView();
      save();
    }

    function revertChoice(prev) {
      if (prev === undefined) delete entry.choice;
      else entry.choice = prev;
      if (!(entry.corrected_text || '').trim()) {
        delete entry.corrected_text;
        input.value = '';
      }
      for (const b of controls) b.setAttribute('aria-pressed', entry.choice === b.value);
      correction.hidden = entry.choice !== 'neither';
      syncNeitherView();
      save();
    }

    for (const value of part.allowed) {
      const option = element('button');
      option.value = value;
      option.setAttribute('aria-pressed', entry.choice === value);
      const text = part.options?.[value] || '';
      if (['A','B','C'].includes(value)) {
        option.append(element('b', value), baseDiff ? baseDiff.views[keys.indexOf(value)] : reading(text));
        optionButtons.set(value, option);
        const from = element('button', 'Start from ' + value);
        from.className = 'from';
        from.onclick = () => { input.value = text; input.oninput(); input.focus(); };
        correction.append(from);
      } else {
        option.textContent = labels[value] || text || value;
        if (part.descriptions?.[value]) option.append(element('small', part.descriptions[value]));
      }
      option.onclick = () => choose(value);
      controls.push(option);
      if (['A','B','C'].includes(value)) {
        mainChoices.append(option);
      } else {
        if (primaryMinor.has(value)) minor.classList.add('has-primary');
        minor.append(option);
      }
    }

    let neitherPreview = null;
    let neitherBody = null;
    if (part.allowed.includes('neither')) {
      neitherPreview = element('button');
      neitherPreview.type = 'button';
      neitherPreview.className = 'neither-preview';
      neitherPreview.setAttribute('aria-pressed', 'true');
      neitherPreview.hidden = true;
      const badge = element('b', '✎');
      badge.setAttribute('aria-hidden', 'true');
      neitherBody = element('span');
      neitherBody.className = 'neither-body';
      const editCue = element('span', 'Edit');
      editCue.className = 'neither-edit';
      editCue.setAttribute('aria-hidden', 'true');
      neitherPreview.append(badge, neitherBody, editCue);
      neitherPreview.onclick = () => choose('neither');
      mainChoices.append(neitherPreview);
    }

    if (keys.length || neitherPreview) box.append(mainChoices);
    if (minor.childElementCount) box.append(minor);
    const note = element('textarea');
    note.className = 'inline-note';
    note.rows = 1;
    note.value = entry.note || '';
    note.placeholder = 'Optional public note';
    note.setAttribute('aria-label', note.placeholder);
    note.oninput = () => { entry.note = note.value; save(); };
    box.append(correction, note);

    const fullDetails = element('details');
    fullDetails.append(element('summary', 'Full lines'));
    fullDetails.hidden = true;
    box.append(fullDetails);

    const rawDetails = element('details');
    rawDetails.append(element('summary', 'Original markup'));
    rawDetails.hidden = true;
    box.append(rawDetails);

    function syncNeitherView() {
      const isNeither = entry.choice === 'neither';
      const corrected = entry.corrected_text || '';
      const hasText = isNeither && !!corrected.trim();

      if (hasText && keys.length) {
        activeDiff = diffViews([...keys.map(k => part.options[k]), corrected]);
      } else {
        activeDiff = baseDiff;
      }

      keys.forEach((k, idx) => {
        const btn = optionButtons.get(k);
        if (!btn) return;
        const nextView = activeDiff ? activeDiff.views[idx] : reading(part.options[k]);
        btn.lastChild.replaceWith(nextView);
      });

      if (neitherPreview) {
        neitherPreview.hidden = !isNeither;
        mainChoices.classList.toggle('has-neither', isNeither);
        if (isNeither) {
          neitherPreview.classList.toggle('is-blank', !hasText);
          neitherBody.replaceChildren();
          if (hasText) {
            const view = activeDiff && keys.length
              ? activeDiff.views[keys.length]
              : reading(corrected);
            neitherBody.append(view);
            const warn = checkMarkupTags(corrected);
            if (warn) {
              const tagWarn = element('span', '⚠ ' + warn);
              tagWarn.className = 'tag-warn';
              tagWarn.setAttribute('role', 'status');
              neitherBody.append(tagWarn);
            }
          } else {
            neitherBody.textContent = 'Neither (blank — unknown reading)';
          }
        }
      }
      mainChoices.hidden = !keys.length && !isNeither;

      while (fullDetails.children.length > 1) fullDetails.lastChild.remove();
      if (baseDiff?.compact || activeDiff?.compact) {
        for (const k of keys) {
          const line = element('p');
          line.append(element('b', k + ' '), reading(part.options[k]));
          fullDetails.append(line);
        }
        if (hasText) {
          const line = element('p');
          line.append(element('b', 'Neither '), reading(corrected));
          fullDetails.append(line);
        }
        fullDetails.hidden = false;
      } else {
        fullDetails.hidden = true;
      }

      activeRaw = [...baseRaw];
      if (hasText && (activeRaw.length || corrected.includes('<'))) {
        activeRaw.push(['Neither', corrected]);
      }
      while (rawDetails.children.length > 1) rawDetails.lastChild.remove();
      if (activeRaw.length) {
        for (const [label, value] of activeRaw) {
          rawDetails.append(element('p', `${label}: ${value}`));
        }
        rawDetails.hidden = false;
      } else {
        rawDetails.hidden = true;
      }
    }

    syncNeitherView();

    partControllers[n] = {
      part,
      entry,
      keys,
      get diff() { return activeDiff; },
      get hasFullLines() { return !!(baseDiff?.compact || activeDiff?.compact); },
      get raw() { return activeRaw; },
      choose,
      revertChoice,
      hasNote: () => !!(entry.note && entry.note.trim()),
      setCorrectedText: val => { input.value = val; entry.corrected_text = val; syncNeitherView(); save(); },
      setNote: val => { note.value = val; entry.note = val; save(); },
    };
    return box;
  }

  function show(i) {
    closeEditorSheet();
    if ($('infoSheet').open) $('infoSheet').close();
    index = i;
    setLandZoom(false);
    toggleContext(false);
    const card = cards[index];
    document.body.classList.toggle('on-finish', !card);
    document.body.classList.toggle('has-detail', !!card?.detail);
    document.body.dataset.cardKind = card ? card.kind : '';
    document.body.classList.toggle('has-note-caption', !!card?.caption && card.kind !== 'agreed');
    $('review').hidden = !card;
    $('finish').hidden = !!card;
    $('filename').textContent = '';
    $('error').textContent = '';
    $('receipt').replaceChildren();
    window.scrollTo(0, 0);
    if (!card) {
      $('question').replaceChildren();
      $('position').textContent = `${id} · ${cards.length} cards reviewed`;
      return;
    }
    $('back').disabled = index === 0;
    $('next').disabled = false;
    const kind = card.kind === 'agreed' ? 'Agreed' : card.kind === 's0_flag' ? 'Flag' :
      card.kind.startsWith('sample_') ? 'Sample' : card.group.includes('unsure') ? 'Unsure' : '';
    $('question').replaceChildren();
    if (kind) { $('question').append(element('span', kind)); $('question').lastChild.className = 'tag'; }
    $('question').append(`${card.column}:${card.line}`);
    $('caption').replaceChildren();
    if (card.auto) $('caption').append('Automatic default: false alarm. ');
    if (card.caption) $('caption').append(card.caption);
    if (card.kind === 'agreed') $('caption').append(reading(card.options.agreed_ok));
    $('detailFrame').hidden = !card.detail;
    $('detail').hidden = !card.detail;
    $('landZoom').hidden = !card.detail;
    if (card.detail) $('detail').src = folder + card.detail;
    else $('detail').removeAttribute('src');
    // Don't rely on CSS alone: an empty image would show its alt text.
    $('detail').style.display = card.detail ? '' : 'none';
    $('detail').onerror = $('scan').onerror = fail;
    $('scan').src = folder + card.image;
    $('preview').hidden = !card.segments;
    partControllers = [];
    $('choices').replaceChildren(...(card.segments || [card]).map((part, n) => decision(card, part, n)));
    activeSpan = card.segments
      ? Math.max(0, card.segments.findIndex(s => !s.allowed.includes(model.answer(card, s).choice)))
      : 0;
    setActiveSpan(activeSpan);
    progress();
  }
  function jump() {
    for (let offset = 1; offset <= cards.length; offset++) {
      const i = (index + offset) % cards.length;
      if (!model.complete(cards[i])) return show(i);
    }
    show(cards.length);
  }
  function advance() {
    return index + 1 === cards.length ? jump() : show(index + 1);
  }
  $('jump').onclick = jump;
  $('back').onclick = () => show(index - 1);
  $('next').onclick = advance;
  $('landBack').onclick = () => show(index - 1);
  $('landNext').onclick = () => {
    const card = cards[index];
    if (card?.segments) {
      const activePart = card.segments[activeSpan];
      const activeAnswered = activePart.allowed.includes(model.answer(card, activePart).choice);
      const nextSpan = findNextUnansweredSpan(card, activeSpan);
      if (activeAnswered && nextSpan !== -1) return setActiveSpan(nextSpan);
    }
    advance();
  };
  $('edit').onclick = () => show(0);
  $('finishReview').onclick = jump;
  $('download').onclick = () => {
    const {json, filename} = transfers.snapshot();
    const link = element('a');
    link.href = URL.createObjectURL(new Blob([json], {type: 'application/json'}));
    link.download = filename;
    link.click();
    $('filename').textContent = `Select ${filename} in Downloads.`;
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  };
  $('upload').href = 'https://github.com/nkprasad12/gesner-review/upload/main/inbox';
  show(index);
}
start().catch(fail);
