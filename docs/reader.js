'use strict';
const $ = id => document.getElementById(id);
const folder = 'packets/demo-v1/';
const fail = () => { $('error').textContent = 'Sample unavailable. Reload or check that the packet is still active.'; };

async function start() {
  const response = await fetch(folder + 'packet.json', {cache: 'no-store'});
  if (!response.ok) throw Error('Packet unavailable');
  const {id, cards, column} = await response.json();
  const key = `gesner-review:${id}`;
  let choices = {};
  try { choices = JSON.parse(localStorage.getItem(key)) || {}; } catch { /* memory only */ }
  let index = Math.max(0, cards.findIndex(card => !choices[card.id]));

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
    $('columnTitle').textContent = `${column.id} · Line ${line}`;
    $('columnError').textContent = '';
    mark($('full'), targetY, [0, column.height]);
    $('columnView').showModal();
    const image = $('columnScan');
    const viewport = $('viewport');
    function center() {
      viewport.scrollTop = image.height * (targetY[0] + targetY[1]) / (2 * column.height)
        - viewport.clientHeight / 2;
    }
    if (image.naturalWidth) center();
    else {
      image.onload = center;
      image.onerror = () => { $('columnError').textContent = 'Column unavailable. Close and try again.'; };
      image.src = folder + column.image;
    }
  };
  $('closeColumn').onclick = () => $('columnView').close();

  function show() {
    toggleContext(false);
    const card = cards[index];
    $('review').hidden = !card;
    $('finish').hidden = !!card;
    $('filename').textContent = '';
    $('error').textContent = '';
    $('position').textContent = card ? `Card ${index + 1} of ${cards.length} · Tap image to enlarge` : 'All cards reviewed';
    if (!card) return;
    $('next').disabled = true;
    $('back').disabled = index === 0;
    $('next').textContent = index + 1 === cards.length ? 'Finish' : 'Next';
    const scan = $('scan');
    function refresh() {
      $('next').disabled = !scan.naturalWidth || !Object.hasOwn(card.options, choices[card.id]);
      for (const button of $('choices').children) {
        button.setAttribute('aria-pressed', button.value === choices[card.id]);
      }
    }
    scan.onerror = fail;
    scan.onload = refresh;
    scan.src = $('zoom').href = folder + card.image;
    $('choices').replaceChildren();
    for (const [label, text] of Object.entries(card.options)) {
      const button = document.createElement('button');
      const letter = document.createElement('b');
      letter.textContent = button.value = label;
      button.append(letter, text);
      button.onclick = () => {
        choices[card.id] = label;
        try { localStorage.setItem(key, JSON.stringify(choices)); }
        catch { $('error').textContent = 'Not saved. Finish before closing this tab.'; }
        refresh();
      };
      $('choices').append(button);
    }
    refresh();
  }
  $('back').onclick = () => { index--; show(); };
  $('next').onclick = () => { index++; show(); };
  $('edit').onclick = () => { index = 0; show(); };
  $('download').onclick = () => {
    const submission = crypto.randomUUID();
    const answers = cards.map(card => ({id: card.id, choice: choices[card.id]}));
    const json = JSON.stringify({packet: id, submission, answers}, null, 2);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([json], {type: 'application/json'}));
    link.download = `${id}-${submission}.json`;
    link.click();
    $('filename').textContent = `Select ${link.download} in Downloads.`;
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  };
  if (location.hostname.endsWith('.github.io')) {
    $('upload').href = `https://github.com/${location.hostname.split('.')[0]}/gesner-review/upload/main/inbox`;
  } else {
    $('upload').textContent = 'Upload link available on GitHub Pages only.';
  }
  show();
}
start().catch(fail);
