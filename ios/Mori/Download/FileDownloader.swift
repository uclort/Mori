import Foundation

/// URLSession download task wrapper with byte-level progress and cooperative cancellation.
final class FileDownloader: NSObject, URLSessionDownloadDelegate {
    static let shared = FileDownloader()

    struct DownloadError: LocalizedError {
        let message: String
        var errorDescription: String? { message }
    }

    struct Response {
        let fileURL: URL
        let mimeType: String?
        let suggestedFilename: String?
        let expectedLength: Int64
    }

    private final class Job {
        let progress: (Int64, Int64) -> Void
        let continuation: CheckedContinuation<Response, Error>
        var movedFile: URL?
        var response: HTTPURLResponse?
        init(progress: @escaping (Int64, Int64) -> Void, continuation: CheckedContinuation<Response, Error>) {
            self.progress = progress
            self.continuation = continuation
        }
    }

    private let lock = NSLock()
    private var jobs: [Int: Job] = [:]

    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.default
        // Idle timeout — stalled CDNs (e.g. TikTokIO) fail fast instead of hanging (upstream 4.8.0)
        config.timeoutIntervalForRequest = 30
        config.timeoutIntervalForResource = 60 * 60 * 6
        config.httpMaximumConnectionsPerHost = 6
        config.httpCookieStorage = .shared
        return URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }()

    func download(_ request: URLRequest, progress: @escaping (Int64, Int64) -> Void) async throws -> Response {
        let holder = TaskHolder()
        return try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Response, Error>) in
                let task = session.downloadTask(with: request)
                lock.lock()
                jobs[task.taskIdentifier] = Job(progress: progress, continuation: cont)
                lock.unlock()
                holder.task = task
                if Task.isCancelled { task.cancel() } else { task.resume() }
            }
        } onCancel: {
            holder.task?.cancel()
        }
    }

    private final class TaskHolder: @unchecked Sendable {
        var task: URLSessionTask?
    }

    private func job(for task: URLSessionTask) -> Job? {
        lock.lock(); defer { lock.unlock() }
        return jobs[task.taskIdentifier]
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64,
                    totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        job(for: downloadTask)?.progress(totalBytesWritten, totalBytesExpectedToWrite)
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        guard let job = job(for: downloadTask) else { return }
        // The temporary file disappears when this method returns — move it now
        let dest = FileManager.default.temporaryDirectory
            .appendingPathComponent("mori-\(UUID().uuidString).part")
        do {
            try FileManager.default.moveItem(at: location, to: dest)
            job.movedFile = dest
        } catch {
            job.movedFile = nil
        }
        job.response = downloadTask.response as? HTTPURLResponse
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        lock.lock()
        let job = jobs.removeValue(forKey: task.taskIdentifier)
        lock.unlock()
        guard let job else { return }

        if let error {
            if let f = job.movedFile { try? FileManager.default.removeItem(at: f) }
            if (error as NSError).code == NSURLErrorCancelled {
                job.continuation.resume(throwing: CancellationError())
            } else {
                job.continuation.resume(throwing: error)
            }
            return
        }
        let http = job.response ?? (task.response as? HTTPURLResponse)
        if let http, !(200..<400).contains(http.statusCode) {
            if let f = job.movedFile { try? FileManager.default.removeItem(at: f) }
            job.continuation.resume(throwing: DownloadError(message: "HTTP \(http.statusCode)"))
            return
        }
        guard let file = job.movedFile else {
            job.continuation.resume(throwing: DownloadError(message: String(localized: "Download failed")))
            return
        }
        let size = (try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int64) ?? 0
        if size == 0 {
            try? FileManager.default.removeItem(at: file)
            job.continuation.resume(throwing: DownloadError(message: String(localized: "The server returned an empty file.")))
            return
        }
        if size < 250_000, Self.looksLikeErrorPage(file) {
            try? FileManager.default.removeItem(at: file)
            job.continuation.resume(throwing: DownloadError(message: String(localized: "The server returned an error page instead of the media (access denied).")))
            return
        }
        job.continuation.resume(returning: Response(fileURL: file,
                                                    mimeType: http?.mimeType,
                                                    suggestedFilename: http?.suggestedFilename,
                                                    expectedLength: http?.expectedContentLength ?? -1))
    }

    /// Small HTML "Access Denied" / 403 pages some CDNs return with HTTP 200 (upstream 4.8.0).
    static func looksLikeErrorPage(_ file: URL) -> Bool {
        guard let handle = try? FileHandle(forReadingFrom: file) else { return false }
        defer { try? handle.close() }
        guard let data = try? handle.read(upToCount: 512),
              let head = String(data: data, encoding: .utf8) ?? String(data: data, encoding: .isoLatin1) else { return false }
        let trimmed = head.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return trimmed.hasPrefix("<!doctype") || trimmed.hasPrefix("<html") || trimmed.hasPrefix("<head")
            || head.contains("Access Denied") || head.contains("403 Forbidden")
    }
}

// MARK: - HLS (m3u8) audio

extension FileDownloader {
    static func isHLS(_ url: String) -> Bool {
        url.range(of: #"\.m3u8(\?|#|$)"#, options: [.regularExpression, .caseInsensitive]) != nil
    }

    private static let hlsSession: URLSession = {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 30
        config.httpCookieStorage = .shared
        return URLSession(configuration: config)
    }()

    /// Downloads every segment of an HLS playlist (following one master → media hop) and
    /// concatenates them into a single file, like the web app's `downloadHlsAudio`.
    /// SoundCloud's non-progressive streams are plain MP3 or fMP4/AAC segments, so a
    /// byte-level merge yields a playable file. Progress: (bytes, segments done, total).
    func downloadHLS(_ request: URLRequest,
                     progress: @escaping (Int64, Int, Int) -> Void) async throws -> Response {
        guard var playlistURL = request.url else { throw DownloadError(message: String(localized: "Invalid download link")) }
        var text = try await Self.fetchText(playlistURL, template: request)
        var parts = Self.parsePlaylist(text, base: playlistURL)
        if let first = parts.first, Self.isHLS(first.absoluteString) {
            playlistURL = first
            text = try await Self.fetchText(playlistURL, template: request)
            parts = Self.parsePlaylist(text, base: playlistURL)
        }
        if text.range(of: #"#EXT-X-KEY:METHOD=(?!NONE)"#, options: .regularExpression) != nil {
            throw DownloadError(message: String(localized: "This stream is encrypted and cannot be saved."))
        }
        guard !parts.isEmpty else { throw DownloadError(message: String(localized: "Empty HLS playlist.")) }

        let dest = FileManager.default.temporaryDirectory.appendingPathComponent("mori-\(UUID().uuidString).part")
        FileManager.default.createFile(atPath: dest.path, contents: nil)
        do {
            let handle = try FileHandle(forWritingTo: dest)
            defer { try? handle.close() }
            var written: Int64 = 0
            for (i, part) in parts.enumerated() {
                try Task.checkCancellation()
                var req = request
                req.url = part
                let (data, response) = try await Self.hlsSession.data(for: req)
                if let http = response as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
                    throw DownloadError(message: "HTTP \(http.statusCode)")
                }
                try handle.write(contentsOf: data)
                written += Int64(data.count)
                progress(written, i + 1, parts.count)
            }
            guard written > 0 else { throw DownloadError(message: String(localized: "The server returned an empty file.")) }
            return Response(fileURL: dest, mimeType: nil, suggestedFilename: nil, expectedLength: written)
        } catch {
            try? FileManager.default.removeItem(at: dest)
            if error is CancellationError || (error as NSError).code == NSURLErrorCancelled { throw CancellationError() }
            throw error
        }
    }

    private static func fetchText(_ url: URL, template: URLRequest) async throws -> String {
        var req = template
        req.url = url
        let (data, response) = try await hlsSession.data(for: req)
        if let http = response as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
            throw DownloadError(message: "HTTP \(http.statusCode)")
        }
        return String(decoding: data, as: UTF8.self)
    }

    /// Init segment (`#EXT-X-MAP`) first, then every URI line, resolved against the playlist URL.
    static func parsePlaylist(_ body: String, base: URL) -> [URL] {
        var urls: [URL] = []
        if let r = body.range(of: #"#EXT-X-MAP:URI=["']([^"']+)["']"#, options: [.regularExpression, .caseInsensitive]) {
            let uri = body[r].replacingOccurrences(of: #"^#EXT-X-MAP:URI=["']|["']$"#, with: "",
                                                   options: [.regularExpression, .caseInsensitive])
            if let u = URL(string: uri, relativeTo: base)?.absoluteURL { urls.append(u) }
        }
        for raw in body.components(separatedBy: .newlines) {
            let line = raw.trimmingCharacters(in: .whitespaces)
            guard !line.isEmpty, !line.hasPrefix("#") else { continue }
            if let u = URL(string: line, relativeTo: base)?.absoluteURL { urls.append(u) }
        }
        return urls
    }
}
