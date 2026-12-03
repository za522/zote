# Changelog

## 3 December 2026 · Publication documentation

Clarified Zote's purpose, native/web/Python architecture, setup prerequisites and verification limits for a public source reader. Preserved the existing application release and local notebooks.

## 0.3.11

- Detect pasted HTML, spreadsheet, CSV and Markdown tables. Offer an editable table or the original plain text.
- Add a Table picker with a hover or drag size preview, plus the `/t-rows-columns` shortcut.
- Save editable tables with black borders and white cells. Preserve the data in notebook copies and exports.

## 0.3.10

- Require a longer, continuous trackpad pull after reaching the bottom. Pause while holding to keep the preview. Release before the threshold to dismiss it immediately, and ignore momentum.
- Add a Pages sidebar with thumbnails, smooth navigation, Shift-click ranges, batch deletion with Undo, and drag reordering.
- Keep the toolbar and sidebar at a fixed scale while zooming. Give the cover lettering a pressed-in finish.

## 0.3.9

- Refine the leather on the shelf and covers with a fine 2048-pixel texture, subdued lighting, a subtle inset edge and clearer lettering.

## 0.3.8

- Restore the dark leather background on the notebook cover by applying the white paper background only to writing sheets.

## 0.3.7

- Require a deliberate pull after the notebook reaches the bottom. Hold the preview through pauses and small reversals, and grow a plus during the sheet reveal.
- Open Paper settings only from the toolbar. Dismiss the panel when scrolling the notebook, clicking outside, or pressing Escape.
- Use a softer, high-resolution leather grain on the shelf and notebook covers.
- Add one-time launcher linking so subsequent releases can be built in the writable project folder.

## 0.3.6

- Grow a translucent sheet during an overscroll pull and settle the new page into place with a short bounce. The Add Page button uses the same arrival animation.
- Animate navigation between the shelf and notebook, with spring feedback on buttons and a reduced-motion mode.
- Keep ink dots in their assigned colours when selected. Replace the Paper dropdowns with a compact panel for orientation, ruling, and page numbers.

## 0.3.5

- Added sticky writing ink for paragraphs and headings, a pressed swatch, green ink, and double-key shortcuts for all four colours.
- Added bullet and numbered lists with Enter to continue, empty Enter to exit, and Backspace or Shift+Tab to remove the marker.
- Removed the grey frame from rendered equations and shortened the editor’s text caret.
- Fixed sheets to portrait or landscape A4. Overflow continues onto the next sheet, and undo restores content and page boundaries together.
- Grouped notebook, page, and zoom controls in the toolbar. Moved orientation, ruling, and page numbers into Paper.

## 0.3.4

Bottom formatting toolbar for bold, italic, underline, alignment and black, blue or red ink. LaTeX cells render locally, translate common spoken or typed math phrases, and open their editable source on double-click. Saved notebook copies preserve formatting and equations.

## 0.3.3

Native File, Edit, View and Window menus. Command-S saves the notebook library. Command-Shift-S writes a portable Zote notebook that File → Open imports as a separate editable copy. Edit adds notebook search, and View exposes navigation and page zoom.

## 0.3.2

Fn push-to-talk works in the Zote window with other dictation apps open. Use distinct global shortcuts to prevent duplicate recording.

## 0.3.1

Fix the speech engine’s shutdown order, feed the meter directly from audio capture, and format numbered dictation after an introductory sentence.

## 0.3.0

Built-in offline English dictation with Parakeet, a live transcription bubble, cancel and finish controls, and optional Fn push-to-talk when another dictation app is closed.

## 0.2.7

Handy dictation cue in the toolbar and an Fn shortcut that focuses the note body for transcription.

## 0.2.6

Section-based contents with page ranges, optional page numbers, confirmation when a page is added, and recoverable notebook deletion from the shelf.

## 0.2.5

The cover and sheets share one scrollable view. A slower bottom pull leaves more time to preview or cancel the next sheet.

## 0.2.4

Live Python syntax highlighting in code cells.

## 0.2.3

Undo and redo for writing and code-cell edits. The page title shares the writing flow, and clicking before a Python cell places a paragraph above it.

## 0.2.2

Cursor-centered page zoom with trackpad pinch, and a blank sheet that rises when pulling past the bottom.

## 0.2.1

Full leather first sheet, shelf add tile, centered naming dialog, live title updates, and a pull-to-reveal page action.

## 0.2.0

Zote name and Z icon, leather notebook covers, and an inline naming step before creating a notebook.

## 0.1.0

Notebook library, automatic contents, A4 sheets, slash commands, local Python cells, and TXT, Markdown, PDF and Word exports.
