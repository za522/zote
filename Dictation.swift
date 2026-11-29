import AVFoundation
import CTranscribe
import Foundation

private let speechRate = 16_000.0

final class LocalSpeech {
    private var model: OpaquePointer?
    private var session: OpaquePointer?

    deinit {
        transcribe_session_free(session)
        transcribe_model_free(model)
    }

    func begin() throws {
        if model == nil {
            guard let url = Bundle.main.url(forResource: "Parakeet-English", withExtension: "gguf") else {
                throw NotesError.problem("Zote’s speech model is missing. Reinstall Zote.")
            }
            try check(transcribe_model_load_file(url.path, nil, &model), step: "load the English model")
        }
        if session == nil {
            try check(transcribe_session_init(model, nil, &session), step: "prepare transcription")
        }
        transcribe_stream_reset(session)
        var stream = transcribe_stream_params()
        transcribe_stream_params_init(&stream)
        var parakeet = transcribe_parakeet_buffered_stream_ext()
        transcribe_parakeet_buffered_stream_ext_init(&parakeet)
        parakeet.left_ms = 5600
        parakeet.chunk_ms = 560
        parakeet.right_ms = 560
        try withUnsafePointer(to: &parakeet) { pointer in
            stream.family = UnsafeRawPointer(pointer).assumingMemoryBound(to: transcribe_ext.self)
            try check(transcribe_stream_begin(session, nil, &stream), step: "start live transcription")
        }
    }

    func feed(_ samples: [Float]) throws -> String {
        try samples.withUnsafeBufferPointer { input in
            try check(transcribe_stream_feed(session, input.baseAddress, Int32(input.count), nil), step: "transcribe audio")
        }
        return text()
    }

    func finish() throws -> String {
        try check(transcribe_stream_finalize(session, nil), step: "finish transcription")
        return text()
    }

    func cancel() { if session != nil { transcribe_stream_reset(session) } }

    private func text() -> String {
        guard let value = transcribe_full_text(session) else { return "" }
        return String(cString: value).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func check(_ status: transcribe_status, step: String) throws {
        if status != TRANSCRIBE_OK { throw NotesError.problem("Could not \(step) (\(status.rawValue)).") }
    }
}

final class DictationCapture {
    private let audio = AVAudioEngine()
    private let work = DispatchQueue(label: "Zote.speech", qos: .userInitiated)
    private var speech: LocalSpeech? // accessed only on the decode queue
    private var queuedSamples: [Float] = []
    private var activeID: String?
    private var decodingID: String? // accessed only on the decode queue
    private var recording = false
    private var tapInstalled = false
    private var deadline: DispatchWorkItem?
    private var report: ((String, String, String) -> Void)?

    func start(_ id: String, report: @escaping (String, String, String) -> Void) {
        guard activeID == nil else { report(id, "error", "Finish the current dictation first."); return }
        activeID = id
        self.report = report
        report(id, "preparing", "")
        switch AVCaptureDevice.authorizationStatus(for: .audio) {
        case .authorized: beginCapture(id)
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .audio) { granted in
                DispatchQueue.main.async {
                    if granted { self.beginCapture(id) }
                    else { self.fail(id, "Allow Zote microphone access in System Settings.") }
                }
            }
        default: fail(id, "Allow Zote microphone access in System Settings.")
        }
    }

    private func beginCapture(_ id: String) {
        guard activeID == id else { return }
        do {
            let input = audio.inputNode
            let format = input.outputFormat(forBus: 0)
            guard format.sampleRate > 0, format.channelCount > 0,
                  let mono = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: speechRate, channels: 1, interleaved: false),
                  let converter = AVAudioConverter(from: format, to: mono) else {
                throw NotesError.problem("Zote could not open the current microphone.")
            }
            work.async {
                do {
                    if self.speech == nil { self.speech = LocalSpeech() }
                    try self.speech?.begin()
                    self.decodingID = id
                    self.queuedSamples.removeAll(keepingCapacity: true)
                } catch { DispatchQueue.main.async { self.fail(id, error.localizedDescription) } }
            }
            input.installTap(onBus: 0, bufferSize: 4096, format: format) { [weak self] buffer, _ in
                let capacity = AVAudioFrameCount(ceil(Double(buffer.frameLength) * speechRate / format.sampleRate) + 64)
                guard let output = AVAudioPCMBuffer(pcmFormat: mono, frameCapacity: capacity) else { return }
                var supplied = false
                var failure: NSError?
                converter.convert(to: output, error: &failure) { _, status in
                    if supplied { status.pointee = .noDataNow; return nil }
                    supplied = true
                    status.pointee = .haveData
                    return buffer
                }
                guard failure == nil, output.frameLength > 0, let channel = output.floatChannelData?[0] else { return }
                let samples = Array(UnsafeBufferPointer(start: channel, count: Int(output.frameLength)))
                self?.enqueue(samples, id: id)
            }
            tapInstalled = true
            try audio.start()
            recording = true
            report?(id, "listening", "")
            let limit = DispatchWorkItem { [weak self] in self?.stop(id) }
            deadline = limit
            DispatchQueue.main.asyncAfter(deadline: .now() + 120, execute: limit)
        } catch { fail(id, error.localizedDescription) }
    }

    private func enqueue(_ samples: [Float], id: String) {
        let sumSquares = samples.reduce(Float(0)) { $0 + $1 * $1 }
        let rms = sqrt(sumSquares / Float(max(1, samples.count)))
        let level = min(1, sqrt(max(0, rms * 6)))
        DispatchQueue.main.async {
            if self.activeID == id && self.recording { self.report?(id, "level", String(level)) }
        }
        work.async {
            guard self.decodingID == id else { return }
            self.queuedSamples.append(contentsOf: samples)
            guard self.queuedSamples.count >= 3840 else { return }
            do {
                let text = try self.speech?.feed(self.queuedSamples) ?? ""
                self.queuedSamples.removeAll(keepingCapacity: true)
                DispatchQueue.main.async {
                    if self.activeID == id && self.recording { self.report?(id, "partial", text) }
                }
            } catch {
                self.decodingID = nil
                DispatchQueue.main.async { self.fail(id, error.localizedDescription) }
            }
        }
    }

    func stop(_ id: String) {
        guard activeID == id else { return }
        guard recording else { cancel(id); return }
        closeMic()
        report?(id, "finishing", "")
        work.async {
            guard self.decodingID == id else { return }
            defer { self.decodingID = nil; self.queuedSamples.removeAll(keepingCapacity: true) }
            do {
                if !self.queuedSamples.isEmpty { _ = try self.speech?.feed(self.queuedSamples) }
                let final = try self.speech?.finish() ?? ""
                DispatchQueue.main.async { self.complete(id, state: "done", text: final) }
            } catch { DispatchQueue.main.async { self.fail(id, error.localizedDescription) } }
        }
    }

    func cancel(_ id: String) {
        guard activeID == id else { return }
        closeMic()
        work.async {
            if self.decodingID == id {
                self.speech?.cancel()
                self.decodingID = nil
                self.queuedSamples.removeAll(keepingCapacity: true)
            }
        }
        complete(id, state: "cancelled", text: "")
    }

    func cancelActive() { if let id = activeID { cancel(id) } }

    func shutdown(_ completion: @escaping () -> Void) {
        cancelActive()
        work.async {
            self.speech = nil
            DispatchQueue.main.async { completion() }
        }
    }

    private func closeMic() {
        deadline?.cancel()
        deadline = nil
        recording = false
        if tapInstalled {
            audio.inputNode.removeTap(onBus: 0)
            tapInstalled = false
        }
        audio.stop()
    }

    private func fail(_ id: String, _ error: String) {
        guard activeID == id else { return }
        closeMic()
        work.async {
            if self.decodingID == id {
                self.speech?.cancel()
                self.decodingID = nil
                self.queuedSamples.removeAll(keepingCapacity: true)
            }
        }
        complete(id, state: "error", text: error)
    }

    private func complete(_ id: String, state: String, text: String) {
        guard activeID == id else { return }
        activeID = nil
        report?(id, state, text)
        report = nil
    }
}

func dictationSmokeTest(_ path: String) throws {
    let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
    guard file.processingFormat.sampleRate == speechRate, file.processingFormat.channelCount == 1,
          let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: 3840) else {
        throw NotesError.problem("Test audio must be 16 kHz mono.")
    }
    let local = LocalSpeech()
    try local.begin()
    var partial = ""
    while file.framePosition < file.length {
        try file.read(into: buffer)
        guard let channel = buffer.floatChannelData?[0], buffer.frameLength > 0 else { break }
        let result = try local.feed(Array(UnsafeBufferPointer(start: channel, count: Int(buffer.frameLength))))
        if result != partial { print("live: \(result)"); partial = result }
    }
    let text = try local.finish()
    guard !partial.isEmpty, !text.isEmpty else { throw NotesError.problem("No live or final transcript.") }
    print("final: \(text)")
}
