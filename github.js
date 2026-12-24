'use strict';

function setupSettings() {
  const repo = 'nkprasad12/gesner-review';
  const storageKey = 'gesner-review:github-token';
  const expiryKey = storageKey + ':expiry';
  const expiry = document.getElementById('expiry');
  const reminder = document.getElementById('reminder');
  function remind() {
    const days = Math.ceil((Date.parse(expiry.value + 'T00:00:00') - Date.now()) / 86400000);
    reminder.hidden = !expiry.value || days > 7;
    reminder.textContent = days > 0 ? `Token expires in ${days} days. Renew in Settings.` : 'Check token expiry in Settings.';
  }
  try { expiry.value = localStorage.getItem(expiryKey) || ''; } catch { /* optional */ }
  remind();
  expiry.onchange = () => {
    try { localStorage.setItem(expiryKey, expiry.value); remind(); }
    catch { status.textContent = 'Unable to save reminder.'; }
  };
  const readerOrigin = 'https://nkprasad12.github.io';
  const el = id => document.getElementById(id);
  const receipt = el('receipt');
  const status = el('tokenStatus');
  const field = el('token');
  class ReviewError extends Error {}

  function savedToken() {
    try { return localStorage.getItem(storageKey); } catch { return null; }
  }
  function resetField() {
    field.value = '';
    field.placeholder = savedToken() ? '•••••••• (saved)' : 'Paste token';
  }
  function message(error) {
    return error instanceof ReviewError ? error.message : 'Network error or timeout. Check your connection and retry.';
  }
  async function api(token, path, body) {
    if (location.origin !== readerOrigin || window.top !== window.self) {
      throw new ReviewError('Open the published reader directly to use GitHub.');
    }
    if (!token) throw new ReviewError('Set up a token in Settings first.');
    const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      method: body ? 'PUT' : 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        ...(body ? {'Content-Type': 'application/json'} : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
      cache: 'no-store', signal: AbortSignal.timeout(25000),
    });
    if (res.status === 401) throw new ReviewError('401: Invalid or expired token. Replace it in Settings.');
    if (res.status === 403) throw new ReviewError('403: Check Contents write permission, branch rules and rate limits.');
    return res;
  }
  function requireOK(res) {
    if (!res.ok) throw new ReviewError(`GitHub ${res.status}: Check repository access and retry.`);
  }

  el('settings').onclick = () => {
    resetField();
    status.textContent = '';
    el('preferences').showModal();
  };
  el('dismiss').onclick = () => el('preferences').close();
  el('preferences').onclose = resetField;
  el('forget').onclick = () => {
    try {
      localStorage.removeItem(storageKey);
      localStorage.removeItem(expiryKey);
      expiry.value = '';
      remind();
      resetField();
      status.textContent = 'Token removed from this browser.';
    } catch { status.textContent = 'Storage unavailable. Clear site data in your browser.'; }
  };
  el('test').onclick = async () => {
    const token = field.value.trim() || savedToken();
    el('forget').disabled = el('test').disabled = field.disabled = true;
    status.textContent = 'Checking repository access…';
    try {
      const result = await api(token, '');
      requireOK(result);
      const data = await result.json();
      if (!data.permissions?.push) throw new ReviewError('Push access not confirmed. Check the repository and account.');
      try { localStorage.setItem(storageKey, token); }
      catch { throw new ReviewError('Storage unavailable. Token not saved.'); }
      resetField();
      status.textContent = 'Token saved. Account can push. A successful draft or submission confirms Contents write access.';
    } catch (error) { status.textContent = message(error); }
    finally { el('forget').disabled = el('test').disabled = field.disabled = false; }
  };

  // One-time setup link: #token=... (the fragment is never sent to any server).
  // Ask before saving so the link can be opened on a laptop just to make a QR code.
  const linked = /^#token=(.+)$/.exec(location.hash);
  if (linked) {
    const token = decodeURIComponent(linked[1]).trim();
    if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(token)) {
      history.replaceState(null, '', location.pathname + location.search);
      alert('The setup link does not contain a valid GitHub token.');
    } else if (confirm('This link contains a GitHub token.\n\nSave it on THIS device?\n\nChoose Cancel on the computer you are using to show the QR code; choose OK on your phone.')) {
      try {
        localStorage.setItem(storageKey, token);
        alert('Token saved on this device. Use Settings → Test token to check it.');
      } catch { alert('Storage unavailable. Token not saved.'); }
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  return {el, receipt, savedToken, api, message, ReviewError, requireOK, repo};
}

function setupTransfers(packet, getAnswers, settings) {
  const {el, receipt, savedToken, api, message, ReviewError, requireOK, repo} = settings;
  const uidKey = `gesner-review:submission:${packet}`;
  let submission;
  try { submission = localStorage.getItem(uidKey); } catch { /* session only */ }
  function newId() {
    submission = crypto.randomUUID();
    try { localStorage.setItem(uidKey, submission); } catch { /* session only */ }
  }
  if (!/^[0-9a-f-]{36}$/.test(submission)) newId();
  // Keep byte-identical retries, including exported_at, across reloads.
  let exportedAt;
  function invalidate() {
    exportedAt = undefined;
    try { localStorage.removeItem(uidKey + ':at'); } catch { /* session only */ }
  }
  function snapshot(draftTime) {
    try { exportedAt ||= localStorage.getItem(uidKey + ':at'); } catch { /* session only */ }
    exportedAt ||= new Date().toISOString();
    try { localStorage.setItem(uidKey + ':at', exportedAt); } catch { /* session only */ }
    const suffix = draftTime ? `-draft-${draftTime}` : '';
    const filename = `${packet}-${submission}${suffix}.json`;
    const json = JSON.stringify({packet, submission, exported_at: exportedAt, ...getAnswers()}, null, 2);
    return {json, filename};
  }
  function report(draft, sha, path) {
    const link = document.createElement('a');
    const commit = /^[a-f0-9]{40}$/.test(sha);
    link.href = `https://github.com/${repo}/` + (commit ? `commit/${sha}` : `blob/main/${path}`);
    link.textContent = commit ? `Commit ${sha.slice(0, 10)}` : 'View identical file';
    link.target = '_blank';
    link.rel = 'noopener';
    receipt.replaceChildren(draft ? 'Draft saved. ' : 'Answers submitted. ', link);
  }
  async function send(draft) {
    const token = savedToken();
    const timestamp = draft ? Date.now() : null;
    // Freeze the snapshot during any asynchronous conflict resolution.
    const controls = document.querySelectorAll('main button, main textarea, #settings');
    const previous = Array.from(controls, button => button.disabled);
    controls.forEach(button => button.disabled = true);
    receipt.textContent = 'Saving to GitHub…';
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const {json, filename} = snapshot(timestamp);
        const path = `${draft ? 'drafts' : 'inbox'}/${filename}`;
        const endpoint = `/contents/${path}`;
        const content = btoa(Array.from(new TextEncoder().encode(json), byte => String.fromCharCode(byte)).join(''));
        // Omit sha: create only, never overwrite another submission.
        const response = await api(token, endpoint, {
          message: `Add ${draft ? 'draft' : 'answers'} for ${packet}`, branch: 'main', content,
        });
        if (![409, 422].includes(response.status)) {
          requireOK(response);
          report(draft, (await response.json()).commit.sha, path);
          return;
        }
        const existing = await api(token, endpoint + '?ref=main');
        if (existing.status === 404) throw new ReviewError(`GitHub ${response.status}: No matching file. Check branch rules and retry.`);
        requireOK(existing);
        const file = await existing.json();
        if (file.encoding !== 'base64' || typeof file.content !== 'string') {
          throw new ReviewError('Cannot verify existing file. Check the inbox before retrying.');
        }
        if (file.content.replace(/\s/g, '') === content) {
          report(draft, null, path);
          // A Contents GET returns a blob SHA, not a commit. Look up the receipt separately.
          try {
            const history = await api(token, `/commits?sha=main&per_page=1&path=${encodeURIComponent(path)}`);
            if (history.ok) report(draft, (await history.json())[0]?.sha, path);
          } catch { /* The identical file is sufficient confirmation. */ }
          return;
        }
        newId();
      }
      throw new ReviewError('Multiple filename conflicts. Check GitHub and retry.');
    } catch (error) {
      receipt.textContent = `${message(error)} Answers kept. ${draft ? 'Retry later.' : 'Retry or download JSON.'}`;
    } finally {
      controls.forEach((button, i) => button.disabled = previous[i]);
    }
  }
  el('submit').onclick = () => send(false);
  el('draft').onclick = () => send(true);
  return {snapshot, invalidate};
}
