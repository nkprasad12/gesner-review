'use strict';
const $ = id => document.getElementById(id);
const fail = () => { $('error').textContent = 'Evidence unavailable. Reload or check that this page is still active.'; };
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

// Show each option as the differing words, highlighted, with a little
// surrounding context, so the choice is obvious without comparing whole lines.
const STYLE = /^<(i|hw|gr|sic|b|sup)\b/, CLOSE = /^<\/(i|hw|gr|sic|b|sup)>$/, KEEP = 4;
const tokens = raw => raw.match(/<[^>]*>|\s+|[^\s<]+/g) || [];
function openTags(toks) {
  const stack = [];
  for (const t of toks) {
    if (STYLE.test(t)) stack.push(t);
    else if (CLOSE.test(t)) stack.pop();
  }
  return stack.join('');
}
function diffViews(texts) {
  const all = texts.map(tokens);
  const shortest = Math.min(...all.map(t => t.length));
  let p = 0;
  while (p < shortest && all.every(t => t[p] === all[0][p])) p++;
  let s = 0;
  while (s < shortest - p && all.every(t => t[t.length - 1 - s] === all[0][all[0].length - 1 - s])) s++;
  if (p === shortest && all.every(t => t.length === shortest)) return null;
  let compact = false;
  const views = all.map(toks => {
    const end = toks.length - s;
    const from = Math.max(0, p - KEEP), to = Math.min(toks.length, end + KEEP);
    const view = element('span');
    if (from > 0) { view.append(element('span', '… ')); view.lastChild.className = 'elide'; compact = true; }
    view.append(reading(openTags(toks.slice(0, from)) + toks.slice(from, p).join('')));
    const mark = element('mark');
    mark.className = 'diff';
    const middle = toks.slice(p, end).join('');
    if (middle.trim()) mark.append(reading(openTags(toks.slice(0, p)) + middle));
    else { mark.textContent = middle ? '␣' : '(omitted)'; mark.style.fontStyle = 'italic'; }
    view.append(mark, reading(openTags(toks.slice(0, end)) + toks.slice(end, to).join('')));
    if (to < toks.length) { view.append(element('span', ' …')); view.lastChild.className = 'elide'; compact = true; }
    return view;
  });
  return {views, compact};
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
  bar.insertBefore($('position'), $('settings'));
  bar.insertBefore($('question'), $('settings'));
  bar.append($('progress'));
  $('settings').textContent = '⚙';
  let state = {};
  try { state = JSON.parse(localStorage.getItem(storage_key)) || {}; }
  catch { $('error').textContent = 'Browser storage unavailable.'; }
  const model = reviewModel(packet, state);
  const transfers = setupTransfers(id, model.exportAnswers, settings);
  let index = Math.max(0, cards.findIndex(card => !model.complete(card)));
  // Packet coordinates are vertical pixel ranges in the original column.
  function mark(frame, [top, bottom], [start, end]) {
    const marker = frame.querySelector('.marker');
    marker.style.top = `${100 * (top - start) / (end - start)}%`;
    marker.style.height = `${100 * (bottom - top) / (end - start)}%`;
  }

  function toggleContext(expanded) {
    $('context').hidden = !expanded;
    $('more').setAttribute('aria-expanded', expanded);
    $('more').textContent = expanded ? 'Less context' : 'More context';
    if (!expanded) return;
    const {context, targetY} = cards[index];
    mark($('context'), targetY, context.boundsY);
    $('excerpt').onerror = fail;
    $('excerpt').src = folder + context.image;
  }
  $('more').onclick = () => toggleContext($('context').hidden);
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
  $('closeColumn').onclick = () => $('columnView').close();

  function progress() {
    const answered = cards.filter(model.complete).length;
    $('progress').max = cards.length;
    $('progress').value = answered;
    $('position').textContent = index === cards.length ? `${id} · ${answered} cards reviewed` :
      `${index + 1}/${cards.length} · ${answered} ✓`;
    $('jump').disabled = answered === cards.length;
    $('finishReview').disabled = answered !== cards.length;
    $('next').textContent = model.complete(cards[index]) ? (index + 1 === cards.length ? 'Finish' : 'Next') : 'Skip';
    if (cards[index].segments) $('preview').textContent = 'Assembled: ' + model.preview(cards[index]);
  }

  function decision(card, part, n) {
    const box = element('section');
    if (card.segments) box.append(element('h3', `Span ${n + 1} of ${card.segments.length}`));
    if (part.ligature_hint) box.append(element('small', 'Check ligature: ' + part.ligature_hint));
    const entry = {...model.answer(card, part)};
    function save() {
      transfers.invalidate();
      $('receipt').replaceChildren();
      try { model.save(part, entry); }
      catch { $('error').textContent = 'Not saved on device. Keep this tab open and save a draft.'; }
      progress();
    }
    const correction = element('div');
    const input = element('textarea');
    input.setAttribute('aria-label', 'Corrected reading');
    input.placeholder = 'Leave blank if the reading is unknown';
    input.spellcheck = false;
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('autocapitalize', 'off');
    input.value = entry.corrected_text || '';
    input.oninput = () => { entry.corrected_text = input.value; save(); };
    correction.append(input);
    correction.hidden = entry.choice !== 'neither';
    const controls = [];
    const minor = element('div');
    minor.className = 'minor';
    const keys = ['A','B','C'].filter(k => part.options?.[k] !== undefined);
    const diff = keys.length > 1 ? diffViews(keys.map(k => part.options[k])) : null;
    const labels = {neither: 'Neither', cant_tell: 'Can’t tell', line_shift: 'Same text, different breaks', agreed_ok: 'Correct', agreed_error: 'Shared error'};
    for (const value of part.allowed) {
      const option = element('button');
      option.value = value;
      option.setAttribute('aria-pressed', entry.choice === value);
      const text = part.options?.[value] || '';
      if (['A','B','C'].includes(value)) {
        option.append(element('b', value), diff ? diff.views[keys.indexOf(value)] : reading(text));
        const from = element('button', 'Start from ' + value);
        from.className = 'from';
        from.onclick = () => { input.value = text; input.oninput(); input.focus(); };
        correction.append(from);
      } else {
        option.textContent = labels[value] || text || value;
        if (part.descriptions?.[value]) option.append(element('small', part.descriptions[value]));
      }
      option.onclick = () => {
        entry.choice = entry.choice === value ? null : value;
        for (const b of controls) b.setAttribute('aria-pressed', entry.choice === b.value);
        correction.hidden = entry.choice !== 'neither';
        save();
      };
      controls.push(option);
      (['A','B','C'].includes(value) ? box : minor).append(option);
    }
    if (minor.childElementCount) box.append(minor);
    const note = element('textarea');
    note.rows = 1;
    note.value = entry.note || '';
    note.placeholder = 'Optional public note';
    note.setAttribute('aria-label', note.placeholder);
    note.oninput = () => { entry.note = note.value; save(); };
    box.append(correction, note);
    if (diff?.compact) {
      const full = element('details');
      full.append(element('summary', 'Full lines'));
      for (const k of keys) {
        const line = element('p');
        line.append(element('b', k + ' '), reading(part.options[k]));
        full.append(line);
      }
      box.append(full);
    }
    const raw = Object.entries(part.options || {}).filter(([key, val]) => ['A','B','C'].includes(key) && val.includes('<'));
    if (raw.length) {
      const details = element('details');
      details.append(element('summary', 'Original markup'));
      for (const [label, value] of raw) details.append(element('p', `${label}: ${value}`));
      box.append(details);
    }
    return box;
  }

  function show(i) {
    index = i;
    toggleContext(false);
    const card = cards[index];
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
    $('detail').hidden = !card.detail;
    if (card.detail) $('detail').src = folder + card.detail;
    else $('detail').removeAttribute('src');
    // Don't rely on CSS alone: an empty image would show its alt text.
    $('detail').style.display = card.detail ? '' : 'none';
    $('detail').onerror = $('scan').onerror = fail;
    $('scan').src = $('zoom').href = folder + card.image;
    $('preview').hidden = !card.segments;
    $('choices').replaceChildren(...(card.segments || [card]).map((part, n) => decision(card, part, n)));
    progress();
  }
  function jump() {
    for (let offset = 1; offset <= cards.length; offset++) {
      const i = (index + offset) % cards.length;
      if (!model.complete(cards[i])) return show(i);
    }
    show(cards.length);
  }
  $('jump').onclick = jump;
  $('back').onclick = () => show(index - 1);
  $('next').onclick = () => index + 1 === cards.length ? jump() : show(index + 1);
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
