import UIKit
import UserNotifications

/// Remembers which post/item combinations were already saved to disk, for the
/// "Skip already downloaded links" option (upstream 4.8.0 "Skip Duplicate URL").
/// Keys are the normalized post URL plus the item title/kind, so expiring CDN
/// links still match after re-analyzing the same post.
enum DownloadIndex {
    private static let defaultsKey = "downloadIndex"
    private static let limit = 3000

    static func key(for request: DownloadRequest) -> String {
        let source = request.sourceURL.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: #"/+$"#, with: "", options: .regularExpression)
            .lowercased()
        let kind = FileNaming.isAudio(type: request.type) ? "audio" : "media"
        let item = MediaDownload(type: request.type, url: request.url)
        let label = item.isTrack ? item.trackTitle : request.title
        return "\(source)#\(kind)#\(label)"
    }

    /// The previously saved file for this request, if it still exists.
    static func existingFile(for request: DownloadRequest) -> URL? {
        guard let rel = (UserDefaults.standard.dictionary(forKey: defaultsKey) as? [String: String])?[key(for: request)] else {
            return nil
        }
        let url = StorageLocations.documents.appendingPathComponent(rel)
        return FileManager.default.fileExists(atPath: url.path) ? url : nil
    }

    static func record(_ request: DownloadRequest, file: URL) {
        let root = StorageLocations.documents.standardizedFileURL.path
        let path = file.standardizedFileURL.path
        guard path.hasPrefix(root) else { return }
        let rel = String(path.dropFirst(root.count)).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        var map = (UserDefaults.standard.dictionary(forKey: defaultsKey) as? [String: String]) ?? [:]
        map[key(for: request)] = rel
        if map.count > limit {
            // Drop entries whose file is gone first; good enough to keep the map bounded
            map = map.filter { FileManager.default.fileExists(atPath: StorageLocations.documents.appendingPathComponent($0.value).path) }
        }
        UserDefaults.standard.set(map, forKey: defaultsKey)
    }
}

/// Local notification when downloads finish while the app is in the background
/// (iOS counterpart of upstream's "Download Notifications" toggle).
@MainActor
enum DownloadNotifier {
    private static var succeeded = 0
    private static var failed = 0
    private static var lastTitle = ""

    static func requestAuthorization() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    /// Called once per finished item. Notifies when the queue drains while backgrounded.
    static func itemFinished(title: String, success: Bool, queueDrained: Bool) {
        guard AppSettings.shared.downloadNotifications else { return }
        if success { succeeded += 1 } else { failed += 1 }
        lastTitle = title
        guard queueDrained else { return }
        defer { succeeded = 0; failed = 0 }
        guard UIApplication.shared.applicationState != .active else { return }

        let content = UNMutableNotificationContent()
        if succeeded + failed == 1 {
            content.title = success ? String(localized: "Download complete") : String(localized: "Download failed")
            content.body = lastTitle
        } else {
            content.title = String(localized: "Downloads finished")
            content.body = failed == 0
                ? String(localized: "\(succeeded) saved")
                : String(localized: "\(succeeded) saved, \(failed) failed")
        }
        content.sound = .default
        let request = UNNotificationRequest(identifier: "mori-download-\(UUID().uuidString)", content: content, trigger: nil)
        UNUserNotificationCenter.current().add(request)
    }
}
