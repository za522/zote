# Zote

A native macOS notebook for writing coding notes alongside runnable Python cells, locally rendered equations, editable tables and local speech transcription. Swift hosts a WKWebView editor; a Python worker gives each open notebook its own Jupyter kernel. Notes and exports stay on the user's Mac.

This is a personal desktop application rather than a hosted notebook service. Building requires macOS Command Line Tools; Python execution currently expects an Anaconda installation at `~/anaconda3`. The install script downloads checksum-verified speech dependencies, installs the app into `~/Applications`, and opens it. Notebook libraries, speech models and built bundles are excluded from this repository.

Open Zote from the Dock or the Desktop. Click the + tile on the notebook shelf and enter a name. Add a writing sheet with + Page or pull far enough past the bottom to open a new sheet. Use the toolbar zoom, pinch, or hold Control while scrolling to zoom at the cursor. Click the percentage to reset.

At the start of a paragraph, type `/c`, `/h1`, or `/h2`, then Space or Enter. In a Python cell, Shift+Enter runs it and Escape moves to the next block. Python variables are shared across the same notebook while the app is open. Cell code and output are saved.

Click an ink swatch to set the colour for new writing, including in H1 and H2. With the text caret active, tap `ii` for black, `oo` for blue, `pp` for red, or `[[` for green in quick succession. Select text to recolour it or change bold, italic, and underline. Alignment applies to the current paragraph or heading.

Type `-` or a number followed by a period and press Space at the start of a paragraph to start a list. Enter adds an item. Enter on an empty item exits the list. Backspace at the start or Shift+Tab removes the current item’s marker. Writing flows to the next A4 sheet when it reaches the bottom. Paper settings live under **Paper**.

Type `/l` then Space to add an equation. Type LaTeX or a short math phrase such as “x squared plus the square root of nine equals y”, or dictate into the same field with Fn. Click Translate to LaTeX or press Shift+Enter. Drag over part of the rendered equation to change its ink or weight. Double-click the equation, or focus it and press Enter, to edit the source. Rendering and phrase conversion run locally. Markdown exports include equation syntax for compatible Markdown viewers. Plain text, PDF and Word include the source.

Notes autosave to `~/Library/Application Support/Code Notes/notebooks.json`. Press Command-S to save immediately. Command-Shift-S saves an editable `.zote` copy to a location you choose. File → Open imports that file as a separate notebook on the shelf. Export creates a text, Markdown, PDF or Word file in the neighboring Exports folder and reveals it in Finder. Use Command-F to find text in the current notebook, Command-G for the next match, and Shift-Command-G for the previous match.

Use `bash install.sh` to rebuild the native app. The editor uses WKWebView. Python runs through the existing Anaconda Jupyter installation. The build requires macOS Command Line Tools.

On a writing sheet, hold Fn in the Zote window to talk. Click Dictate or press Option+Shift+D to toggle recording. Escape cancels. Give other running dictation apps a different shortcut to prevent double recording. The build packages transcribe.cpp and Parakeet Unified English. Audio is processed locally and Zote saves only the inserted text.

## Source map

- `Notes.swift`: native window, notebook storage, bridge, imports and exports.
- `Dictation.swift`: local speech integration.
- `web/`: editor, page navigation, formatting, equations and tables.
- `kernel.py`: per-notebook Jupyter execution bridge.
- `install.sh`: native build, bundled speech assets and installation.
- `CHANGELOG.md` and `ITERATIONS.md`: release behaviour, verification and known limitations.

## Lightweight source checks

```sh
for script in web/*.js; do node --check "$script"; done
python3 -c 'import ast, pathlib; ast.parse(pathlib.Path("kernel.py").read_text())'
```

These check syntax. Native compilation additionally requires the speech framework; full editor/kernel checks use an isolated notebook. A successful source check does not establish microphone permissions, speech accuracy or current installed-app behaviour. See `ITERATIONS.md` for the verification actually performed per change.
