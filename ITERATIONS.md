# Zote iterations

## 3 December 2026 · GitHub publication completed

- Refreshed the existing GitHub CLI authorization through the signed-in Chrome account and created [za522/zote](https://github.com/za522/zote) as the public source repository.
- Fetched the empty remote, pushed the existing history without rewriting dates or commits, and verified remote `main` at `ec992ca5270add3018ee5ce719356771ad9ba577`. The earlier authentication/publication blockers below are resolved.
- This follow-up records publication only; it does not change the installed application, notebooks or the verification limits recorded during preparation.

## 3 December 2026 · GitHub publication preparation

- Located the existing eight-commit source history through `c4838b1`; preserve it when publishing rather than replacing it with a new source dump.
- Added a public README introduction, architecture map, platform/Python prerequisites and lightweight source-check commands. Notebook libraries, exports, speech weights and compiled bundles remain excluded.
- Checked all six first-party editor JavaScript files and Python worker syntax. Compiled the current Swift sources against the existing speech framework into an isolated temporary location. The existing local bundle failed strict signature checking because of Finder resource metadata; a separate copy with that metadata cleared, the freshly compiled executable and a fresh ad-hoc signature passed deep/strict signature verification. The installed/running app and user notebooks were not changed. No fresh microphone, dictation or live Jupyter interaction is claimed.
- Tracked-source credential-pattern scan found no matching private-key or common token patterns. GitHub publication is pending refreshed authentication: the old CLI token is invalid, SSH authentication fails, and the in-app GitHub browser is signed out. Verify remote divergence and the final remote commit after login.

Update this file with every completed change and commit it with the source. Push completed commits to `za522/zote`. See [AGENTS.md](AGENTS.md) for the checkout and verification workflow.

## 0.3.5 · 29 November 2026

- Writing ink stays selected for paragraphs, H1 and H2. Click a pressed swatch or tap `ii`, `oo`, `pp` or `[[` within 300 ms for black, blue, red or green. A single key still types normally. The blue and red palette entries are lighter, and older notes keep their colour when opened.
- Rendered equations sit directly on paper. The grey cell returns when the source opens. Tighter text line heights shorten the caret.
- Dash and Space starts a bullet. A number, period or closing parenthesis, and Space starts a numbered item. Enter continues. Empty Enter, Backspace at the start, and Shift+Tab exit. Overflow can split the text of a list item without adding another marker.
- Sheets stay A4 in either orientation. Long prose and blocks flow forward onto following sheets. Large code or equation cells scroll internally. Undo and redo restore page boundaries with content. Existing content stays on its assigned page when earlier text is shortened.
- The top toolbar groups notebook navigation, page controls, and notebook actions. Paper contains orientation, ruling and page numbers.

**Verification.** The native Swift app built and passed signature verification in staging. An isolated WKWebView test exercised sticky green, blue and red ink, the H1 and H2 paths, shortcut suppression, lists, equation display and editing, and a 22,050-character paste across six A4 sheets. It checked text retention, caret transfer, undo and redo, landscape dimensions, and editable copy import. JavaScript and Python syntax checks passed. The sandbox blocked the Jupyter worker’s local connection, so the kernel run remains unverified in this session.

**Release status.** The signed build was staged. The installed copy is outside the session’s writable directories. GitHub publication is pending because this shell has no network access, the saved GitHub CLI credential is invalid, and the browser session was signed out.

### 30 November 2026 · Release workflow follow-up

- Use one staged build and reuse a single isolated test instance when an interactive check needs one. Close it at the end, bound UI attempts and check the version at the normal launcher before calling an update installed.
- Confirmed the signed staged build is 0.3.5 and the normal Desktop launcher still targets the installed 0.3.4 bundle. Retried publishing. The shell still could not resolve github.com and GitHub CLI still reported the saved za522 credential as invalid.

## 0.3.6 · 30 November 2026

- Give the overscroll preview translucent paper that grows with the pull. A committed sheet expands and settles while the view scrolls into place. Add Page uses the same landing and adds the sheet without rebuilding the notebook viewer.
- Add shelf and notebook transitions and spring feedback on controls. Reduced Motion skips the moving transitions.
- Give every ink swatch a dedicated colour dot. Replace the Paper dropdowns with an anchored panel showing orientation, ruling, and page numbering together.
- Verified the page creation and Reduced Motion paths, ink palette, and Paper control state with background checks. The saved notebook was compared with the pre-upgrade backup without editing the user's library. The existing native executable was reused in the signed, staged 0.3.6 build. Interactive checks and installation in Applications remain pending. The GitHub host could not be resolved from this session.

## 0.3.7 · 1 December 2026

- Keep normal scrolling separate from page creation. Once the notebook reaches the bottom, extra scroll input builds the preview toward a 400-pixel threshold. Pauses and small reversals hold progress. A deliberate reverse or Escape cancels the pull. The plus grows with the preview and fades into the committed sheet.
- Keep Paper hidden until its button opens the panel. Close it on notebook scroll, outside click, or Escape. The shelf and covers use a softer, higher-resolution leather grain.
- Stage the release with strict signature verification before placing it at `local-build/Zote.app`, then verify the signed contents again. macOS adds Finder package metadata in the workspace. The one-time launcher setup backs up the installed bundle and saved notebook library and redirects the existing launcher to the writable build.
- Background checks passed for bottom gating, pull threshold, preview retention and cancellation, arrival scroll handling, and Paper visibility. Interactive motion and texture appearance were not evaluated on the running app. This session cannot write to Applications. GitHub publication remains blocked because the shell cannot resolve github.com.

## 0.3.8 · 1 December 2026

- Apply the paper background only to writing sheets. The generic paper shorthand had reset the cover's leather image and brown fallback, leaving pale type on white.
- Checked the cover and sheet selectors, verified the JPEG and signed bundle, and confirmed the existing Desktop launcher resolves to 0.3.8 with the corrected stylesheet. The running app was left open. GitHub remains unreachable from this session.

## 0.3.9 · 1 December 2026

- Replace the shelf and cover texture with a finer, low-contrast 2048 × 2048 grain at 2× density. Soften the lighting and title shadow, and replace dashed edging with a quiet inset border.
- Reviewed the resized texture, verified the bundled assets and signed build, and confirmed the Desktop launcher resolves to 0.3.9. The running app was left open. GitHub remains unreachable from this session.

## 0.3.10 · 1 December 2026

- Use native trackpad gesture phases to distinguish a held swipe from release and momentum. Require 1,050 pixels of additional pull after reaching the bottom and at least 460 ms within the gesture. Hold the preview through pauses and dismiss it immediately on release before the threshold. Keep the Add Page button as the direct action.
- Add a Pages sidebar in the notebook toolbar. Navigate by thumbnail, select ranges with Shift-click, toggle individual selections with Command-click, delete a selection in one undoable action, and drag selected pages to reorder. Page numbers, contents, and saved order follow the change.
- Put the notebook in its own scrolling viewport so zoom and horizontal panning stay below the fixed toolbar. Give the leather cover title and contents a recessed shadow.
- Compiled and signed the native build, then verified 0.3.10 and its editor assets through the Desktop launcher. Background checks covered release and momentum cancellation, the longer threshold, range selection, grouped reordering, deletion through the last page, and the captured undo state. No live notebook was opened for testing. GitHub remains unreachable from this session.

## 0.3.11 · 1 December 2026

- Offer Convert to table or Paste as text when a notebook paragraph receives tabular clipboard data. Recognize HTML tables, TSV, CSV and Markdown locally.
- Add a Table picker to the top toolbar. Hover or drag across the grid to choose dimensions. Use `/t-rows-columns` and Space or Enter for direct insertion. Table cells are editable, black-bordered and white.
- Save table data in notebook copies and exports. TXT and PDF carry the cell data as delimited text. Markdown and Word receive HTML table markup.
- Background checks covered clipboard detection, picker drag, import and export, and the bundled editor files. Verified the signed 0.3.11 build through the Desktop launcher. No live notebook was opened during testing. GitHub remains unreachable from this session.
