# Gesner 1749 · phone transfer test

Two synthetic decisions using scan details from column v3c0731, lines 36 and 77. No answer key. The demo JSON is **not** a production answer file. Nothing is applied automatically.

Image as digitized by the CAMENA Project, Heidelberg-Mannheim (Universitätsbibliothek Mannheim, Wk 2224) — https://mateo.uni-mannheim.de/camenaref/gesner.html

## One-time setup on Android

The [published reader](https://nkprasad12.github.io/gesner-review/) uses GitHub Pages (`main`, `/docs`). Public scans, answers and drafts may remain in Git history even after deletion. No corporate network or GitHub Mobile app is required.

- [ ] In Chrome, sign in to GitHub as the repository owner. Go to your avatar → **Settings → Developer settings → Personal access tokens → [Fine-grained tokens](https://github.com/settings/personal-access-tokens) → Generate new token**. Do not use a classic token.
- [ ] Name it `Gesner phone review`. Select resource owner **nkprasad12** and a short expiration, e.g. **30 days**.
- [ ] **Repository access → Only select repositories → nkprasad12/gesner-review**. Under **Permissions → Add permissions → Repository permissions**, choose **Contents: Read and write**. Leave Metadata at the required read-only default. Add nothing else. Check the summary, then **Generate token**.
- [ ] Copy the token directly to **Settings** in the published reader on the same phone. Confirm the browser address is the HTTPS reader linked above. Paste into the masked field and tap **Test token**. Expect “Token saved.” Close Settings. The repository check verifies account push access; only a successful write confirms the token’s Contents permission.

**Storage trade-off:** the token can modify this entire repo, including the reader, not just the inbox. The reader stores it in localStorage, shared by **all** pages on the nkprasad12.github.io origin, and sends it only to the GitHub API in an authorization header. Use only on a trusted device if you trust every site on that origin. Never include the token in a URL, note, export, screenshot, chat, commit or issue. **Forget token** removes the saved copy in this browser only; revoke it in GitHub’s fine-grained token settings if lost, exposed or no longer needed. To rotate, forget the old token, generate a replacement and repeat setup.

## Phone round trip

- [ ] Open the reader on home Wi-Fi, without corporate VPN. Check the attribution and tap the first scan to enlarge it. Try **More context** (three lines above and below), then **Show column**. Check line 36 is highlighted. Pinch-zoom, pan, zoom out and tap **Close**. Check the same card and context remain.
- [ ] Select **A**. Optionally tap **Save draft to public GitHub** to test write access. Confirm the commit link. Drafts are public snapshots under `drafts/`, not submissions or automatic backups. Reload resumes from browser storage, not from GitHub.
- [ ] Go to the Greek card, check line 77, select **B**, then **Finish → Submit answers**. These are transport test inputs, not asserted readings. Expect **Answers submitted** and a commit link; verify its `inbox/demo-v1-…json` file. No browser file picker needed.
- [ ] If interrupted, retry unchanged. A matching file counts as success; a different file is never overwritten and gets a new submission ID. On 401 replace the token; on 403 check Contents permission, branch rules and rate limits. **Download JSON** is a local fallback; manual web upload may fail on Android. Never upload a second copy after a successful submission.
- [ ] On the workstation in this repository, run `python3 check_inbox.py --fetch`. Expect the inspected commit, `VALID`, the filename and `['A', 'B']`. It reads only inbox JSON and expects exactly one demo submission. Check competing submissions manually. Without `--fetch`, the validator inspects local HEAD. Review incoming commits before integrating them into local `main`.

## Local verification

With Node, Playwright and its Chromium browser installed, run `node tests/phone.cjs`. The Pixel 5 test intercepts all requests and uses only a dummy token. No real credential or GitHub writes are needed.
