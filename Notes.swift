import AppKit
import WebKit
import CoreText
import UniformTypeIdentifiers

enum NotesError: LocalizedError {
    case problem(String)
    var errorDescription: String? {
        if case let .problem(message) = self { return message }
        return nil
    }
}

final class KernelBridge {
    private let queue = DispatchQueue(label: "CodeNotes.kernel")
    private var process: Process?
    private var input: FileHandle?
    private var output: FileHandle?
    private var buffer = Data()

    func run(notebook: String, source: String, completion: @escaping (Result<Any, Error>) -> Void) {
        queue.async {
            do {
                if self.process?.isRunning != true { try self.start() }
                guard let input = self.input, let output = self.output else {
                    throw NotesError.problem("Python kernel unavailable.")
                }
                var request = try JSONSerialization.data(withJSONObject: ["notebook": notebook, "source": source])
                request.append(10)
                try input.write(contentsOf: request)
                while self.buffer.firstIndex(of: 10) == nil {
                    let chunk = output.availableData
                    guard !chunk.isEmpty else { throw NotesError.problem("The Python kernel stopped.") }
                    self.buffer.append(chunk)
                }
                let end = self.buffer.firstIndex(of: 10)!
                let result = try JSONSerialization.jsonObject(with: self.buffer.prefix(upTo: end))
                self.buffer.removeSubrange(...end)
                DispatchQueue.main.async { completion(.success(result)) }
            } catch {
                DispatchQueue.main.async { completion(.failure(error)) }
            }
        }
    }

    private func start() throws {
        let python = NSString(string: "~/anaconda3/bin/python").expandingTildeInPath
        guard FileManager.default.isExecutableFile(atPath: python),
              let script = Bundle.main.url(forResource: "kernel", withExtension: "py") else {
            throw NotesError.problem("The local Anaconda Python runtime could not be found.")
        }
        let child = Process()
        let fromApp = Pipe(), toApp = Pipe()
        child.executableURL = URL(fileURLWithPath: python)
        child.arguments = [script.path]
        child.standardInput = fromApp
        child.standardOutput = toApp
        child.standardError = FileHandle.nullDevice
        try child.run()
        process = child
        input = fromApp.fileHandleForWriting
        output = toApp.fileHandleForReading
        buffer = Data()
    }
}

func writePDF(_ sections: [[String: Any]], to url: URL) throws {
    let bytes = NSMutableData()
    guard let consumer = CGDataConsumer(data: bytes),
          let context = CGContext(consumer: consumer, mediaBox: nil, nil) else {
        throw NotesError.problem("Could not create the PDF.")
    }
    let margin: CGFloat = 48
    for section in sections {
        let landscape = section["position"] as? String == "landscape"
        var bounds = CGRect(x: 0, y: 0, width: landscape ? 841.89 : 595.28, height: landscape ? 595.28 : 841.89)
        let pageInfo = [kCGPDFContextMediaBox as String: Data(bytes: &bounds, count: MemoryLayout<CGRect>.size)] as CFDictionary
        let width = bounds.width - 2 * margin
        var top = bounds.height - margin
        func nextPage() {
            context.endPDFPage()
            context.beginPDFPage(pageInfo)
            top = bounds.height - margin
        }
        context.beginPDFPage(pageInfo)
        for block in section["blocks"] as? [[String: String]] ?? [] {
            guard let text = block["text"], !text.isEmpty else { continue }
            let kind = block["kind"]
            if kind == "image" {
                if let data = Data(base64Encoded: text),
                   let bitmap = NSBitmapImageRep(data: data), let image = bitmap.cgImage {
                    let scale = min(width / CGFloat(image.width), (bounds.height - 2 * margin) / CGFloat(image.height), 1)
                    let height = CGFloat(image.height) * scale
                    if top - height < margin { nextPage() }
                    context.draw(image, in: CGRect(x: margin, y: top - height, width: CGFloat(image.width) * scale, height: height))
                    top -= height + 10
                }
                continue
            }
            let font: NSFont
            switch kind {
            case "title": font = .systemFont(ofSize: 28, weight: .semibold)
            case "h1": font = .systemFont(ofSize: 19, weight: .semibold)
            case "h2": font = .systemFont(ofSize: 15, weight: .semibold)
            case "code": font = .monospacedSystemFont(ofSize: 10, weight: .regular)
            default: font = .systemFont(ofSize: 12)
            }
            let paragraph = NSMutableParagraphStyle()
            paragraph.lineBreakMode = .byCharWrapping
            let attributed = NSAttributedString(string: text, attributes: [.font: font, .paragraphStyle: paragraph, .foregroundColor: NSColor.black])
            let framesetter = CTFramesetterCreateWithAttributedString(attributed)
            var offset = 0
            while offset < attributed.length {
                if top - margin < font.pointSize * 2 { nextPage() }
                let path = CGPath(rect: CGRect(x: margin, y: margin, width: width, height: top - margin), transform: nil)
                let frame = CTFramesetterCreateFrame(framesetter, CFRange(location: offset, length: 0), path, nil)
                let visible = CTFrameGetVisibleStringRange(frame)
                guard visible.length > 0 else { throw NotesError.problem("A line could not fit on the PDF page.") }
                CTFrameDraw(frame, context)
                let size = CTFramesetterSuggestFrameSizeWithConstraints(framesetter, visible, nil, CGSize(width: width, height: 10_000), nil)
                top -= ceil(size.height) + (kind == "title" ? 18 : 8)
                offset += visible.length
                if offset < attributed.length { nextPage() }
            }
        }
        context.endPDFPage()
    }
    context.closePDF()
    try (bytes as Data).write(to: url, options: .atomic)
}

final class NotesApp: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate, NSMenuItemValidation {
    private var window: NSWindow!
    private var web: WKWebView!
    private let kernel = KernelBridge()
    private let directory = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Code Notes", isDirectory: true)
    private var storage: URL { directory.appendingPathComponent("notebooks.json") }
    private var recoveryMode = false
    private var editorReady = false
    private var activeNotebook = ""
    private var searchText = ""
    private var notebookFileType: UTType { UTType(filenameExtension: "zote") ?? .data }
    private var functionKeyMonitor: Any?
    private var pullMonitor: Any?
    private var trackpadScrolling = false
    private let dictation = DictationCapture()

    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "notes")
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1070, height: 790),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "Zote"
        window.minSize = NSSize(width: 355, height: 360)
        window.contentView = web
        window.center()
        window.makeKeyAndOrderFront(nil)
        installMenus()
        functionKeyMonitor = NSEvent.addLocalMonitorForEvents(matching: .flagsChanged) { [weak self] event in
            if event.keyCode == 63 {
                let pressed = event.modifierFlags.contains(.function)
                if !pressed || event.modifierFlags.intersection([.command, .control, .shift, .option]).isEmpty {
                    self?.call("voiceFn", [pressed])
                }
            }
            return event
        }
        pullMonitor = NSEvent.addLocalMonitorForEvents(matching: .scrollWheel) { [weak self] event in
            guard let self = self, event.window === self.window else { return event }
            if !event.momentumPhase.isEmpty || event.phase.contains(.ended) || event.phase.contains(.cancelled) {
                self.setTrackpadScrolling(false)
            } else if event.phase.contains(.began) || event.phase.contains(.changed) {
                self.setTrackpadScrolling(true)
            }
            return event
        }
        if let entry = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "web") {
            web.loadFileURL(entry, allowingReadAccessTo: entry.deletingLastPathComponent())
        }
        NSApp.activate(ignoringOtherApps: true)
    }

    private func installMenus() {
        let menu = NSMenu()
        func addMenu(_ title: String) -> NSMenu {
            let item = NSMenuItem()
            let submenu = NSMenu(title: title)
            item.submenu = submenu
            menu.addItem(item)
            return submenu
        }
        func command(_ menu: NSMenu, _ title: String, _ action: Selector, _ key: String = "") -> NSMenuItem {
            let item = menu.addItem(withTitle: title, action: action, keyEquivalent: key)
            item.target = self
            return item
        }
        let app = addMenu("Zote")
        app.addItem(withTitle: "About Zote", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "Hide Zote", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "Quit Zote", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")

        let file = addMenu("File")
        _ = command(file, "New Notebook…", #selector(newNotebook), "n")
        _ = command(file, "Open…", #selector(openNotebook), "o")
        file.addItem(.separator())
        _ = command(file, "Save", #selector(saveNotebook), "s")
        _ = command(file, "Save As…", #selector(saveNotebookAs), "S")
        let export = NSMenu(title: "Export")
        file.addItem(withTitle: "Export", action: nil, keyEquivalent: "").submenu = export
        for (title, format) in [("Plain Text", "txt"), ("Markdown", "md"), ("PDF", "pdf"), ("Word", "docx")] {
            command(export, title, #selector(exportNotebook(_:))).representedObject = format
        }
        file.addItem(.separator())
        file.addItem(withTitle: "Close Window", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")

        let edit = addMenu("Edit")
        _ = command(edit, "Undo", #selector(undoNote), "z")
        _ = command(edit, "Redo", #selector(redoNote), "Z")
        edit.addItem(.separator())
        for (label, selector, shortcut) in [("Cut", "cut:", "x"), ("Copy", "copy:", "c"),
             ("Paste", "paste:", "v"), ("Select All", "selectAll:", "a")] {
            edit.addItem(withTitle: label, action: NSSelectorFromString(selector), keyEquivalent: shortcut)
        }
        edit.addItem(.separator())
        _ = command(edit, "Find…", #selector(findInNotebook), "f")
        _ = command(edit, "Find Next", #selector(findNext), "g")
        _ = command(edit, "Find Previous", #selector(findPrevious), "G")

        let view = addMenu("View")
        _ = command(view, "Notebook Shelf", #selector(showShelf))
        _ = command(view, "Cover", #selector(showCover))
        view.addItem(.separator())
        _ = command(view, "Zoom In", #selector(zoomIn), "=")
        _ = command(view, "Zoom Out", #selector(zoomOut), "-")
        _ = command(view, "Actual Size", #selector(actualSize), "0")

        let windows = addMenu("Window")
        windows.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windows.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        NSApp.windowsMenu = windows
        NSApp.mainMenu = menu
    }

    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        guard editorReady, window.attachedSheet == nil else { return false }
        switch item.action {
        case #selector(newNotebook), #selector(openNotebook), #selector(saveNotebook):
            return !recoveryMode
        case #selector(undoNote), #selector(redoNote):
            return true
        case #selector(findNext), #selector(findPrevious):
            return !activeNotebook.isEmpty && !searchText.isEmpty
        default:
            return !activeNotebook.isEmpty
        }
    }

    @objc private func newNotebook() { call("menuCommand", ["new"]) }
    @objc private func saveNotebook() { call("menuCommand", ["save"]) }
    @objc private func saveNotebookAs() { call("menuCommand", ["saveAs"]) }
    @objc private func showShelf() { call("menuCommand", ["shelf"]) }
    @objc private func showCover() { call("menuCommand", ["cover"]) }
    @objc private func zoomIn() { call("menuCommand", ["zoomIn"]) }
    @objc private func zoomOut() { call("menuCommand", ["zoomOut"]) }
    @objc private func actualSize() { call("menuCommand", ["actualSize"]) }
    @objc private func exportNotebook(_ item: NSMenuItem) {
        if let format = item.representedObject as? String { call("menuCommand", ["export", format]) }
    }

    @objc private func openNotebook() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [notebookFileType]
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = false
        panel.beginSheetModal(for: window) { response in
            guard response == .OK, let url = panel.url else { return }
            do {
                let data = try Data(contentsOf: url)
                guard let raw = String(data: data, encoding: .utf8) else {
                    throw NotesError.problem("This file isn’t a Zote notebook.")
                }
                self.call("openNotebookCopy", [raw])
            } catch { self.call("saveProblem", [error.localizedDescription]) }
        }
    }

    @objc private func findInNotebook() {
        let prompt = NSAlert()
        prompt.messageText = "Find in Notebook"
        prompt.addButton(withTitle: "Find")
        prompt.addButton(withTitle: "Cancel")
        let field = NSSearchField(frame: NSRect(x: 0, y: 0, width: 250, height: 24))
        field.stringValue = searchText
        field.setAccessibilityLabel("Find in Notebook")
        prompt.accessoryView = field
        prompt.window.initialFirstResponder = field
        prompt.beginSheetModal(for: window) { response in
            guard response == .alertFirstButtonReturn, !field.stringValue.isEmpty else { return }
            self.searchText = field.stringValue
            self.findNext()
        }
    }

    @objc private func findNext() { find(backwards: false) }
    @objc private func findPrevious() { find(backwards: true) }
    private func find(backwards: Bool) {
        let config = WKFindConfiguration()
        config.backwards = backwards
        config.wraps = true
        web.find(searchText, configuration: config) { result in
            if !result.matchFound { self.call("showStatus", ["No matches found"]) }
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationDidResignActive(_ notification: Notification) {
        setTrackpadScrolling(false)
        call("voiceReleased", [])
    }
    private func setTrackpadScrolling(_ active: Bool) {
        guard active != trackpadScrolling else { return }
        trackpadScrolling = active
        if editorReady { call("pagePullPhase", [active]) }
    }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        dictation.shutdown { sender.reply(toApplicationShouldTerminate: true) }
        return .terminateLater
    }

    @objc private func undoNote() { call("editHistory", [false]) }
    @objc private func redoNote() { call("editHistory", [true]) }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.isFileURL == true ? .allow : .cancel)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.isFileURL == true,
              let body = message.body as? [String: Any], let action = body["action"] as? String else { return }
        let key = body["key"] as? String ?? ""
        do {
            switch action {
            case "menuState":
                let notebook = body["notebook"] as? String ?? ""
                if notebook != activeNotebook { searchText = "" }
                activeNotebook = notebook
                editorReady = true
            case "load":
                if FileManager.default.fileExists(atPath: storage.path) {
                    do {
                        let data = try Data(contentsOf: storage)
                        guard let snapshot = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                              snapshot["books"] is [[String: Any]] else { throw NotesError.problem("Invalid notes file.") }
                        reply(key, String(decoding: data, as: UTF8.self))
                    } catch {
                        recoveryMode = true
                        reply(key, nil, "Could not load saved notebooks. The original file is still in Application Support.")
                    }
                } else { reply(key, nil) }
            case "save":
                guard !recoveryMode, let snapshot = body["data"] as? String else {
                    throw NotesError.problem("The notebook library could not be saved.")
                }
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                try Data(snapshot.utf8).write(to: storage, options: .atomic)
                if !key.isEmpty { reply(key, true) }
            case "saveCopy":
                saveNotebookCopy(body, key: key)
            case "run":
                guard let notebook = body["notebook"] as? String, let source = body["source"] as? String else { return }
                kernel.run(notebook: notebook, source: source) { result in
                    switch result {
                    case .success(let response): self.reply(key, response)
                    case .failure(let error): self.reply(key, nil, error.localizedDescription)
                    }
                }
            case "dictate":
                guard let id = body["id"] as? String, let command = body["command"] as? String else { return }
                switch command {
                case "start":
                    dictation.start(id) { [weak self] token, status, text in self?.call("voiceUpdate", [token, status, text]) }
                case "stop": dictation.stop(id)
                case "cancel": dictation.cancel(id)
                default: break
                }
            case "export":
                export(body, key: key)
            default: break
            }
        } catch {
            if action == "save" && key.isEmpty { call("saveProblem", ["Could not save notes. " + error.localizedDescription]) }
            else { reply(key, nil, error.localizedDescription) }
        }
    }

    private func call(_ method: String, _ arguments: [Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: arguments),
              let json = String(data: data, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.\(method)(...\(json))")
    }

    private func reply(_ key: String, _ result: Any?, _ error: String? = nil) {
        call("reply", [key, result ?? NSNull(), error as Any? ?? NSNull()])
    }

    private func saveNotebookCopy(_ body: [String: Any], key: String) {
        guard let data = body["data"] as? String else { reply(key, nil, "Missing notebook."); return }
        let panel = NSSavePanel()
        panel.allowedContentTypes = [notebookFileType]
        let title = (body["title"] as? String ?? "Notebook").replacingOccurrences(of: "/", with: "-")
            .replacingOccurrences(of: ":", with: "-")
        panel.nameFieldStringValue = title + ".zote"
        panel.beginSheetModal(for: window) { response in
            guard response == .OK, let url = panel.url else { self.reply(key, nil); return }
            do {
                try Data(data.utf8).write(to: url, options: .atomic)
                self.reply(key, url.lastPathComponent)
            } catch { self.reply(key, nil, error.localizedDescription) }
        }
    }

    private func export(_ body: [String: Any], key: String) {
        guard let ext = body["ext"] as? String, ["txt", "md", "docx", "pdf"].contains(ext),
              let text = body["text"] as? String, let html = body["html"] as? String else { return }
        let title = (body["title"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "/", with: "-")
            .replacingOccurrences(of: ":", with: "-")
        let exports = directory.appendingPathComponent("Exports", isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: exports, withIntermediateDirectories: true)
            let basename = title.isEmpty ? "Notebook" : String(title.prefix(100))
            let url = exports.appendingPathComponent(basename + " " + UUID().uuidString.prefix(8) + "." + ext)
            writeExport(key: key, ext: ext, text: text, html: html, url: url, sections: body["sections"] as? [[String: Any]] ?? [])
        } catch { self.reply(key, nil, error.localizedDescription) }
    }

    private func exportReady(_ key: String, _ url: URL) {
        guard FileManager.default.fileExists(atPath: url.path) else { reply(key, nil, "Export file was not created."); return }
        reply(key, url.lastPathComponent)
        NSWorkspace.shared.activateFileViewerSelecting([url])
    }

    private func writeExport(key: String, ext: String, text: String, html: String, url: URL, sections: [[String: Any]]) {
            do {
                if ext == "pdf" {
                    try writePDF(sections, to: url)
                    self.exportReady(key, url)
                } else if ext == "docx" {
                    DispatchQueue.global(qos: .userInitiated).async {
                        do {
                            let utility = Process(), input = Pipe(), output = Pipe()
                            utility.executableURL = URL(fileURLWithPath: "/usr/bin/textutil")
                            utility.arguments = ["-stdin", "-format", "html", "-convert", "docx", "-stdout"]
                            utility.standardInput = input
                            utility.standardOutput = output
                            utility.standardError = FileHandle.nullDevice
                            try utility.run()
                            try input.fileHandleForWriting.write(contentsOf: Data(html.utf8))
                            try input.fileHandleForWriting.close()
                            let document = output.fileHandleForReading.readDataToEndOfFile()
                            utility.waitUntilExit()
                            guard utility.terminationStatus == 0, document.starts(with: [0x50, 0x4B]) else { throw NotesError.problem("Word export failed.") }
                            try document.write(to: url, options: .atomic)
                            DispatchQueue.main.async { self.exportReady(key, url) }
                        } catch { DispatchQueue.main.async { self.reply(key, nil, error.localizedDescription) } }
                    }
                } else {
                    try Data(text.utf8).write(to: url, options: .atomic)
                    self.exportReady(key, url)
                }
            } catch { self.reply(key, nil, error.localizedDescription) }
    }
}

@main
enum ZoteMain {
    static func main() {
        if CommandLine.arguments.count == 3, CommandLine.arguments[1] == "--dictation-smoke" {
            do { try dictationSmokeTest(CommandLine.arguments[2]); exit(0) }
            catch { fputs(error.localizedDescription + "\n", stderr); exit(1) }
        }
        let app = NSApplication.shared
        let delegate = NotesApp()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        app.run()
    }
}
