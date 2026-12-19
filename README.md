# Gesner 1749 · phone review

Review an active production page against its original scans. Submitting records your decisions; it does **not** apply them to the dictionary.

Image as digitized by the CAMENA Project, Heidelberg-Mannheim (Universitätsbibliothek Mannheim, Wk 2224) — https://mateo.uni-mannheim.de/camenaref/gesner.html

## One-time setup on Android

The [published reader](https://nkprasad12.github.io/gesner-review/) uses GitHub Pages (`main`, `/docs`). Public scans, answers and drafts may remain in Git history even after deletion. No corporate network or GitHub Mobile app is required.

- [ ] In Chrome, sign in to GitHub as the repository owner. Go to your avatar → **Settings → Developer settings → Personal access tokens → [Fine-grained tokens](https://github.com/settings/personal-access-tokens) → Generate new token**. Do not use a classic token.
- [ ] Name it `Gesner phone review`. Select resource owner **nkprasad12** and a short expiration, e.g. **30 days**.
- [ ] **Repository access → Only select repositories → nkprasad12/gesner-review**. Under **Permissions → Add permissions → Repository permissions**, choose **Contents: Read and write**. Leave Metadata at the required read-only default. Add nothing else. Check the summary, then **Generate token**.
- [ ] Copy the token directly to **Settings** in the published reader on the same phone. Confirm the browser address is the HTTPS reader linked above. Paste into the masked field and tap **Test token**. Expect “Token saved.” Close Settings. The repository check verifies account push access; only a successful write confirms the token’s Contents permission.

**Storage trade-off:** the token can modify this entire repo, including the reader, not just the inbox. The reader stores it in localStorage, shared by **all** pages on the nkprasad12.github.io origin, and sends it only to the GitHub API in an authorization header. Use only on a trusted device if you trust every site on that origin. Never include the token in a URL, note, export, screenshot, chat, commit or issue. **Forget token** removes the saved copy in this browser only; revoke it in GitHub’s fine-grained token settings if lost, exposed or no longer needed. To rotate, forget the old token, generate a replacement and repeat setup.

## Review on the phone

- [ ] In **Settings**, optionally enter the token expiry date from GitHub. The reader displays a reminder when opened within seven days of expiry. This setting does not renew the token.
- [ ] Choose an active page. Reopening it resumes at the first unanswered card. Use **More context** to see three lines above and below, or **Show column** to read the full scan centered on the marked line. Pinch to zoom; **Close** returns to the same card.
- [ ] Choose a reading per disputed span. **Original markup** shows editorial detail. **Neither** permits typing a correction or starting from a candidate; leave the correction blank for an unknown reading. **Can’t tell** is a decision. Tap an already selected choice to clear it. Notes are public on upload.
- [ ] **Skip** and **Next unanswered** let you return later. Progress is local to this browser. **Save draft to public GitHub** creates an optional dated snapshot under `drafts/`, not an inbox submission. No automatic recovery from remote drafts.
- [ ] After all cards are answered, choose **Finish → Submit answers**. Look for the GitHub commit link and keep local progress until processing is confirmed. On failure retry unchanged. Identical files count as success; conflicting submissions are never overwritten. **Download JSON** provides the same file as a local backup.

## Publish and ingest from the workstation

1. From the sibling OCR checkout, run `.venv/bin/python -m src.production.phone_packet results/production/review_2026-12-17a.html` for a new frozen page, substituting its actual filename. This requires the original column images and refuses to overwrite an existing packet. Do not regenerate a page already under review.
2. Add its ID and card count to [the active list](docs/packets/index.json). Review the generated assets and metadata before publishing both together. Keep the original desktop HTML locally: private pipeline annotations are intentionally not published.
3. In the OCR checkout, `python3 -m src.production.phone_ingest --fetch --page 2026-12-17a` reads the sibling review repo’s remote inbox and validates against local issued data. Without `--fetch`, it inspects local HEAD. Drafts are ignored. On a conflict, compare candidates before selecting `--submission UUID`.
4. The command stages a desktop-compatible answer file in the OCR checkout under `results/production/answers/`, records a local receipt and **never applies it**. Hand it off for separate application. After application, reconcile remote changes, remove the packet directory and active list entry together and republish. This removes the live review, not public history.

## Local verification

With Node, Playwright and its Chromium browser installed, run `node tests/phone.cjs`. The Pixel 5 test intercepts all requests and uses only a dummy token. No real credential or GitHub writes are needed.
