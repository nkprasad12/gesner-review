# Gesner 1749 · phone transfer test

Two synthetic decisions using scan details from column v3c0731, lines 36 and 77. No answer key. The demo JSON is **not** a production answer file. Nothing is applied automatically.

Image as digitized by the CAMENA Project, Heidelberg-Mannheim (Universitätsbibliothek Mannheim, Wk 2224) — https://mateo.uni-mannheim.de/camenaref/gesner.html

## Owner checklist — once

- [ ] Confirm permission to publish the two CAMENA crops. Everything committed, including answers, will be public even after removal from Pages.
- [ ] Sign into your personal account at [GitHub](https://github.com/new). Create **gesner-review** under that account, **Public**, no template, no README, license or gitignore. Do not use an existing snapshot repo.
- [ ] In the local **gesner-review** directory (not the OCR checkout), inspect `git status --short` (expect clean) and `git ls-files` (only this README, validator, demo site and inbox marker). Using your normal authorized GitHub access, run the following yourself, replacing YOUR-LOGIN with the account name:

  ```sh
  git remote add origin https://github.com/YOUR-LOGIN/gesner-review.git
  git push -u origin main
  ```

- [ ] In the new repo: **Settings → Pages → Build and deployment → Source → Deploy from a branch**. Select **main**, **/docs**, **Save**. Keep the default github.io domain. After the Pages deployment succeeds, use **Visit site**. Bookmark the address ending in `/gesner-review/`. No token, Actions secrets or GitHub app setup needed.

## Owner checklist — Android test

- [ ] Use normal home Wi-Fi, no corporate VPN. In Chrome sign in to the same GitHub account, then open the Pages bookmark. Confirm the Latin crop, attribution and both choices appear without downloading a packet. Tap the crop to check enlargement and close the image tab. Tap **More context** for three lines above and below, then **Show column**. Check the highlighted line 36, pinch-zoom and pan, zoom out, and tap **Close**. The same card and context should remain. Repeat for line 77 on the Greek card.
- [ ] Choose **A**, **Next**; reload. Expect the Greek card. Tap **Back** to confirm A is still selected. Tap **Next**, choose **B**, **Finish**, then **Download JSON** once. These are transport test inputs, not asserted readings.
- [ ] Tap **Open GitHub upload page**. If Android sends it to GitHub Mobile, copy the link into Chrome instead. If necessary select **⋮ → Desktop site**. Alternatively navigate to the repository’s `inbox/` directory in Chrome and select **Add file → Upload files**.
- [ ] **Choose your files → Downloads**, select the exact `demo-v1-…json` name displayed by the reader. Check the destination is `inbox/` on `main`. **Commit changes** directly to `main`, then confirm the file on GitHub. Do not post an issue or commit a second copy. If file selection fails, record the browser version and failure point; this is the main unverified part of the test.
- [ ] Back in the local **gesner-review** directory, run `python3 check_inbox.py --fetch`. Expect the commit ID, `VALID`, the uploaded filename and `['A', 'B']`. Compare the commit with GitHub. The command only fetches and validates. Without `--fetch` it inspects local HEAD, not uncommitted files.
- [ ] After verifying the remote changes are just the test JSON, `git merge --ff-only origin/main` before the next local publication. To retire this standalone test, disable Pages in **Settings → Pages** (branch **None**), then remove the demo site and test JSON in a normal cleanup commit if desired. This does not erase public history.

## Optional later experiment — not in this reader

Only if implementing direct submission: personal GitHub **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**. Select personal resource owner, short expiration, **Only select repositories → gesner-review**, **Repository permissions → Contents: Read and write**, default Metadata read only, nothing else. No path-only scope exists. Never commit a token or put one in a URL. The demo has no token input; do not generate one for this test.
