# Gesner 1749 · phone review

Review an active production page against its original scans. Submitting records your decisions; it does **not** apply them to the dictionary.

Image as digitized by the CAMENA Project, Heidelberg-Mannheim (Universitätsbibliothek Mannheim, Wk 2224) — https://mateo.uni-mannheim.de/camenaref/gesner.html

## One-time setup on Android

The [published reader](https://nkprasad12.github.io/gesner-review/) uses GitHub Pages (`gh-pages`, `/` root). Public scans, answers and drafts may remain in Git history even after deletion. No corporate network or GitHub Mobile app is required.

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

`main` stores reader source and phone submissions, not packet assets. The publisher takes committed `main` reader files from this local checkout and writes a **new single-root `gh-pages` branch** at the same project URL. No branch switch is needed in this checkout. Use one authoritative publishing workstation. A force push removes earlier snapshots from branch history but cannot purge existing clones, caches, or older `main` history.

1. From the sibling OCR checkout, issue each new phone page once: `.venv/bin/python -m src.production.phone_packet results/production/review_2026-12-17a.html` (substitute the new filename). Do not issue pages in progress on desktop. Keep the original desktop HTML, column images, and ignored `docs/packets/` directories. These directories define the issued set used by publication and ingestion. **Do not clean them between runs.** On a new workstation restore every issued, unapplied page from its original before publishing.
2. Run `.venv/bin/python -m src.production.phone_publish` for an offline dry run. Check the active list and hygiene report. The publisher rebuilds all issued dated packets except those in `data/production/applied_answers.json`, verifies them against the issued local copies, and regenerates `packets/index.json` at the site root. If a packet changed, investigate rather than replacing it under an active storage key.
3. To publish non-interactively after the nightly batch, run `.venv/bin/python -m src.production.phone_publish --push` once. This repeats checks and replaces **only** `gh-pages` on the dedicated review repo. Requires the normal authorized SSH setup. For the initial migration, publish this branch before removing the live packets from remote `main`. Switch **Settings → Pages → Deploy from a branch → gh-pages → / (root) → Save** and verify the bookmarked page before updating remote `main`.
4. Run `python3 -m src.production.phone_ingest --fetch --page 2026-12-17a` from the OCR checkout to read the remote `main` inbox and validate against local issued data. Without `--fetch`, it inspects local HEAD. Drafts are ignored. Compare competing submissions before selecting `--submission UUID`.
5. Ingestion stages desktop-compatible JSON under `results/production/answers/` and records a local receipt. It **does not apply** answers. After separate application updates the ledger, rerun publication to remove the applied page. Preserve the local packet for reproducibility.

## Local verification

With the local 17a packet, Node, Playwright and its Chromium browser installed, run `node tests/phone.cjs`. The Pixel 5 test intercepts all requests and uses only a dummy token. No real credential or GitHub writes are needed.
