# Zote iterations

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
