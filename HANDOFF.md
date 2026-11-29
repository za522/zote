# Zote handoff

**Status as of 29 November 2026:** The source is at Zote 0.3.5. See [ITERATIONS.md](ITERATIONS.md) for the latest work and release status. Zote is Zain’s personal Mac notebook for coding and quant notes. The aim is to use it day to day and add features one at a time as real needs come up.

For a fresh chat, use this file as product context. A plain ChatGPT chat may need the source files attached to inspect or edit them. In Codex, use the local source directory below. Begin a new change from the current app and the relevant source files.

## What the app feels like

A shelf of leather notebooks. Each notebook opens to an engraved cover with contents, then a continuous scroll of A4 pages. On a page, Zain types like a document and drops in headings, runnable Python or equations using slash commands. The interface uses quiet Mac chrome, a system typeface, four writing inks and minimal on-screen instructions. The font and size hierarchy come from body text, H1 and H2. Preserve the Python syntax palette.

Keep interactions responsive. Notebook overlays, page reveals and zoom should carry a visible sense of where the change came from. Respect keyboard and touch access and Reduced Motion. Use the native macOS menus for familiar commands. Keep the notebook data local and keep the writing surface simple.

## What works now

| Area | Current behaviour |
|---|---|
| **Shelf and cover** | The plus tile opens a centred naming dialog. A name is required. Rename the notebook on its leather cover and the name updates in the toolbar and shelf. The shelf’s × confirms before moving a notebook into a recoverable Trash. |
| **Pages** | The leather cover and all writing sheets scroll together. Use **+ Page** or pull beyond the bottom to reveal a blank sheet. The pull has a hold before it commits. New pages give a status message. Sheets are fixed portrait or landscape A4, with blank, lined or grid paper. Overflow flows to the next sheet. Page numbers appear by default and can be toggled. |
| **Contents and zoom** | The cover has a clickable contents list. H1 headings start sections with page ranges. Named pages provide fallback entries when there are no H1s. H2 entries are optional. An empty contents list shows a dash. Zoom follows the pointer or pinch midpoint. The toolbar also has −, + and a percentage that resets zoom. |
| **Writing and formatting** | At the start of a paragraph, type `/h1` or `/h2`, then Space or Enter. The bottom toolbar does bold, italic, underline, left/centre/right alignment and black, blue, red or green ink. Ink stays active for typing and supports `ii`, `oo`, `pp` and `[[`. Styles and ink also apply to selected text. Alignment applies to its paragraph or heading. Lists start with a dash or a number and period, followed by Space. Undo and redo capture page boundaries with the content. Clicking above a code cell can insert a paragraph. |
| **Python** | `/c` creates a syntax-highlighted code cell. **Run** or **Shift+Enter** executes it. **Escape** moves to the next writing block. Code, text output and supported PNG figures are saved. Each notebook has a separate Jupyter kernel while the app is running. Variables reset when its kernel stops. Run only code you trust. |
| **Equations** | `/l` creates a LaTeX cell. Type raw LaTeX or a common maths phrase, or dictate the phrase into the field. **Translate to LaTeX** or **Shift+Enter** renders a centred, numbered equation directly on the paper. The source editor has line numbers. Select part of the rendered equation to apply ink or bold. Double-click the equation, or focus it and press Enter, to edit the source. Translating valid LaTeX again reports “Already in LaTeX.” Phrase conversion is an offline rules-based parser for common expressions and selected formula names. |
| **Dictation** | Hold **Fn** while Zote is focused and release to insert. The toolbar’s Dictate button or **⌥⇧D** toggles recording. **Escape** cancels. A bubble shows live text and a meter driven by microphone input. The English Parakeet model runs on-device. If Handy or another app also listens for Fn globally, it can record at the same time. Give the other app its own shortcut. |
| **Native menus** | **⌘N** new notebook, **⌘O** import a `.zote` copy, **⌘S** save, **⌘⇧S** save an editable copy, **⌘Z / ⌘⇧Z** undo/redo, and **⌘F / ⌘G / ⌘⇧G** find/next/previous. File also offers exports. View offers shelf, cover and zoom. Window offers standard window controls. |

## Files and persistence

| Item | Location |
|---|---|
| Editable source | [code-notes](</Users/zainahmad/Documents/Career Tracker/code-notes>) |
| Installed app | [Zote.app](</Users/zainahmad/Applications/Zote.app>) |
| Desktop launcher | `~/Desktop/Zote.app`, a link to the installed app. The Dock should use the same installed app. |
| Live notebooks | `~/Library/Application Support/Code Notes/notebooks.json` |
| Exports | `~/Library/Application Support/Code Notes/Exports/` |

**The old name still matters.** The visible name is Zote. The bundle ID is `local.zain.code-notes`, and the app binary is `CodeNotes`. The data folder deliberately keeps the old **Code Notes** name so existing notebooks load. Changing that path without a migration can make a healthy library look empty.

The app autosaves to one local JSON library using atomic writes. ⌘S also waits for a save acknowledgement. If the library cannot load, the native app enters recovery mode and blocks writes to protect the file. ⌘⇧S creates a separate, editable version-1 `.zote` copy. ⌘O imports it to the shelf with new notebook, page and block IDs, so editing the copy does not change the original.

TXT, Markdown, PDF and Word exports are separate from Save As. Markdown exports equations as LaTeX math blocks. TXT, PDF and Word carry the equation source. The PDF exporter uses CoreText and currently writes prose as text with heading/code styles, so it does not reproduce all inline formatting from the editor.

## Where to change things

| File | Responsibility |
|---|---|
| [Notes.swift](</Users/zainahmad/Documents/Career Tracker/code-notes/Notes.swift>) | AppKit window and menus, WKWebView, native save/open/export panels, local JSON persistence and the Python/JavaScript bridge. PDF uses CoreText. Word conversion uses macOS `textutil`. |
| [web/app.js](</Users/zainahmad/Documents/Career Tracker/code-notes/web/app.js>) | Shelf, document state, contents, page navigation and pull, zoom, slash commands, undo/redo, cell rendering, dictation UI and export serialization. |
| [web/index.html](</Users/zainahmad/Documents/Career Tracker/code-notes/web/index.html>) and [web/style.css](</Users/zainahmad/Documents/Career Tracker/code-notes/web/style.css>) | Editor shell, local scripts, layout, controls and motion. The app loads bundled files through WKWebView. There is no web server to start. |
| [web/formatting.js](</Users/zainahmad/Documents/Career Tracker/code-notes/web/formatting.js>), [web/equations.js](</Users/zainahmad/Documents/Career Tracker/code-notes/web/equations.js>), [web/python-syntax.js](</Users/zainahmad/Documents/Career Tracker/code-notes/web/python-syntax.js>) | Prose formatting and sanitization, maths phrase conversion, and Python highlighting. MathLive 0.111.4 and fonts are vendored under `web/vendor/mathlive`. |
| [kernel.py](</Users/zainahmad/Documents/Career Tracker/code-notes/kernel.py>) | JSON-lines worker using `jupyter_client`. Starts one kernel per notebook, returns text and PNG outputs, and resets a kernel on timeout or worker errors. The Swift launcher expects `~/anaconda3/bin/python`. |
| [Dictation.swift](</Users/zainahmad/Documents/Career Tracker/code-notes/Dictation.swift>) | AVFoundation mic capture and meter, serialized local speech decoding, stream lifecycle and clean shutdown. It uses transcribe.cpp 0.4.2 and a bundled Parakeet Unified English model. |
| [install.sh](</Users/zainahmad/Documents/Career Tracker/code-notes/install.sh>), [Info.plist](</Users/zainahmad/Documents/Career Tracker/code-notes/Info.plist>), [Icon.swift](</Users/zainahmad/Documents/Career Tracker/code-notes/Icon.swift>) | Stage and sign the Mac app, bundle resources, set version and permissions, and generate the Z icon. |

The state is a library of notebooks, pages and typed blocks. Plain notes have text and may have sanitized rich formatting and alignment. Code blocks can include output. Equation blocks keep editable source and the last successfully translated LaTeX. Keep older notebooks readable when changing that schema. Zote has its own Git repository within `code-notes/`. Its intended remote is `za522/zote`.

## Release history

| Version | Iteration |
|---|---|
| **0.1.0** | Notebook shelf, contents, A4 sheets, slash commands, local Python and TXT/MD/PDF/Word exports. |
| **0.2.0** | Zote name and Z icon, leather notebooks and naming step. |
| **0.2.1** | Full-page leather cover, shelf plus tile, centred name overlay, live rename and page pull. |
| **0.2.2** | Pointer-centred zoom, trackpad pinch and a real sheet preview that rises from below. |
| **0.2.3** | Undo/redo for writing and code, page title in the writing flow, and a way to type above cells. |
| **0.2.4** | Live Python syntax highlighting. |
| **0.2.5** | Continuous scroll across cover and all pages, with a slower page pull. |
| **0.2.6** | Contents by section with page ranges, optional numbers, page-added feedback and recoverable shelf deletion. |
| **0.2.7** | Handy-era dictation cue and Fn integration. |
| **0.3.0** | Built-in English dictation with Parakeet, live preview and finish/cancel controls. |
| **0.3.1** | Fixed speech shutdown, connected the meter directly to audio capture and added basic numbered dictation formatting. |
| **0.3.2** | Fn push-to-talk in the Zote window even when another dictation app is running. |
| **0.3.3** | Native File/Edit/View/Window menus, explicit Save, editable Save As/Open, Find and View shortcuts. |
| **0.3.5** | Sticky four-colour ink and keyboard shortcuts, lists, fixed A4 overflow, unframed rendered equations and grouped notebook controls. |
| **0.3.4** | Bottom formatting toolbar, three inks and editable, numbered LaTeX cells with local phrase conversion. |

## Working on the next feature

1. Read [AGENTS.md](</Users/zainahmad/Documents/Career Tracker/code-notes/AGENTS.md>), [PRODUCT.md](</Users/zainahmad/Documents/Career Tracker/code-notes/PRODUCT.md>) and [DESIGN.md](</Users/zainahmad/Documents/Career Tracker/code-notes/DESIGN.md>). Use a separate test notebook for new behaviours, especially saves, imports and deletion. Preserve the real library.
2. Check edited JavaScript with `node --check`, verify the Python worker, build the native app and test the actual shortcut or visible behaviour in Zote. Update ITERATIONS.md for every change. Update the changelog and version for a shipped iteration. Commit and push completed changes to `za522/zote`, and record publication blockers.
3. Rebuild locally with `bash "/Users/zainahmad/Documents/Career Tracker/code-notes/install.sh"`. The installer needs macOS Command Line Tools and uses a network connection for speech assets or notices during the build. It stages and signs the app before replacing the installed bundle. If the old app process is still open, quit and reopen it to load the new build. Verify the existing shelf still opens.
