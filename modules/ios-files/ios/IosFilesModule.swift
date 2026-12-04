import ExpoModulesCore
import Foundation
import UIKit

/** Settles the share promise once, from whichever dismissal callback fires first. */
private final class ShareDismissal: NSObject, UIPopoverPresentationControllerDelegate, UIAdaptivePresentationControllerDelegate {
  private var onDone: (() -> Void)?
  init(onDone: @escaping () -> Void) { self.onDone = onDone }
  func finish() {
    guard let done = onDone else { return }
    onDone = nil
    done()
  }
  /** true while nothing has settled the share promise yet. */
  var pending: Bool { return onDone != nil }
  /** Drops the callback without calling it (the caller settles the promise itself). */
  func abandon() { onDone = nil }
  func popoverPresentationControllerDidDismissPopover(_ popoverPresentationController: UIPopoverPresentationController) { finish() }
  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { finish() }
}

/**
 * iOS only.
 * - A008 G-05: the database and listing photos stay out of iCloud / computer backups (Android has
 *   allowBackup=false). The flag is set on the folders: everything inside them is excluded.
 * - B-111: `shareFile` — the share sheet with a promise that ALWAYS settles. expo-sharing's resolves only from
 *   UIActivityViewController's completion handler, which an iPad popover closed by tapping outside it never calls, so
 *   S-23 never got to ask "Did you save the backup?" (and the App lock stayed suspended). A popover / sheet dismissal
 *   delegate settles it too.
 * - G-06: the "Automatic backup" folder picked with expo-file-system's Directory.pickDirectoryAsync is a
 *   security-scoped URL that dies with the process; a bookmark (kept in settings) reopens it on every launch and in
 *   the background task. Same design as A006 modules/backup-folder.
 */
public class IosFilesModule: Module {
  /** Kept alive while a share sheet is up (delegates are weak). */
  private var shareDismissal: ShareDismissal?

  public func definition() -> ModuleDefinition {
    Name("TallyshopIosFiles")

    /** The share sheet for one local file; resolves when it is closed however it was closed (sent, cancelled, tapped outside). */
    AsyncFunction("shareFile") { (url: URL, title: String, promise: Promise) in
      guard let root = self.appContext?.utilities?.currentViewController() else {
        throw NSError(domain: "IosFiles", code: 2, userInfo: [NSLocalizedDescriptionKey: "No view controller to present from"])
      }
      // Present from the top-most view controller: presenting from one that already presents something is dropped (B-112).
      var top: UIViewController = root
      while let next = top.presentedViewController, !next.isBeingDismissed { top = next }
      let activity = UIActivityViewController(activityItems: [url], applicationActivities: nil)
      if !title.isEmpty { activity.title = title }
      let dismissal = ShareDismissal { [weak self] in
        self?.shareDismissal = nil
        promise.resolve(nil)
      }
      self.shareDismissal = dismissal
      activity.completionWithItemsHandler = { _, _, _, _ in dismissal.finish() }
      activity.presentationController?.delegate = dismissal
      if let popover = activity.popoverPresentationController {
        popover.sourceView = top.view
        popover.sourceRect = CGRect(x: top.view.bounds.midX, y: top.view.bounds.midY, width: 0, height: 0)
        popover.permittedArrowDirections = []
        popover.delegate = dismissal
      }
      top.present(activity, animated: true)
      // B-112: a sheet that was never shown never closes either, so the JS side would wait for ever (iPhone SE: "Creating
      // …pdf…" spinner, no sheet). If nothing is on screen shortly after, reject so the caller can fall back.
      DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) { [weak activity] in
        guard dismissal.pending else { return }
        if let shown = activity, shown.presentingViewController != nil { return }
        dismissal.abandon()
        // B-116: it may still appear a moment later (and the JS side tries again): never leave a stray sheet behind.
        activity?.dismiss(animated: false)
        promise.reject("ERR_SHARE_NOT_PRESENTED", "The share sheet could not be shown")
      }
    }
    .runOnQueue(.main)

    /** Marks a file or folder (and so everything in it) as not backed up to iCloud / a computer. */
    Function("excludeFromBackup") { (uri: URL) throws in
      var url = uri
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try url.setResourceValues(values)
    }

    Function("isExcludedFromBackup") { (uri: URL) -> Bool in
      let v = try? uri.resourceValues(forKeys: [.isExcludedFromBackupKey])
      return v?.isExcludedFromBackup ?? false
    }

    /** Call right after the picker returns, while the URL is still in scope. */
    Function("makeBookmark") { (uri: URL) throws -> String in
      let ok = uri.startAccessingSecurityScopedResource()
      defer { if ok { uri.stopAccessingSecurityScopedResource() } }
      let data = try uri.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
      return data.base64EncodedString()
    }

    /** Folder URL + whether the bookmark should be re-made (folder moved / renamed). */
    Function("resolve") { (bookmark: String) throws -> [String: Any] in
      let (url, stale) = try Self.resolve(bookmark)
      return ["uri": url.absoluteString, "stale": stale]
    }

    /** Copy a local file (the backup written to the app's cache) into the folder, replacing a file of that name. */
    AsyncFunction("copyInto") { (bookmark: String, source: URL, name: String) throws in
      try Self.withFolder(bookmark) { folder in
        let target = folder.appendingPathComponent(name)
        var coordError: NSError?
        var copyError: Error?
        NSFileCoordinator().coordinate(writingItemAt: target, options: .forReplacing, error: &coordError) { url in
          do {
            if FileManager.default.fileExists(atPath: url.path) { try FileManager.default.removeItem(at: url) }
            try FileManager.default.copyItem(at: source, to: url)
          } catch {
            copyError = error
          }
        }
        if let e = coordError ?? copyError { throw e }
      }
    }

    /** File names in the folder (sub-folders left out). */
    AsyncFunction("list") { (bookmark: String) throws -> [String] in
      try Self.withFolder(bookmark) { folder in
        let items = try FileManager.default.contentsOfDirectory(
          at: folder, includingPropertiesForKeys: [.isDirectoryKey], options: [.skipsHiddenFiles])
        return items.compactMap { u in
          let dir = (try? u.resourceValues(forKeys: [.isDirectoryKey]))?.isDirectory ?? false
          return dir ? nil : u.lastPathComponent
        }
      }
    }

    /** Deletes one file in the folder; a missing file is fine. */
    AsyncFunction("remove") { (bookmark: String, name: String) throws in
      try Self.withFolder(bookmark) { folder in
        let target = folder.appendingPathComponent(name)
        if FileManager.default.fileExists(atPath: target.path) { try FileManager.default.removeItem(at: target) }
      }
    }
  }

  private static func resolve(_ bookmark: String) throws -> (URL, Bool) {
    guard let data = Data(base64Encoded: bookmark) else {
      throw NSError(domain: "IosFiles", code: 1, userInfo: [NSLocalizedDescriptionKey: "Bad bookmark"])
    }
    var stale = false
    let url = try URL(resolvingBookmarkData: data, options: [], relativeTo: nil, bookmarkDataIsStale: &stale)
    return (url, stale)
  }

  private static func withFolder<T>(_ bookmark: String, _ body: (URL) throws -> T) throws -> T {
    let (folder, _) = try resolve(bookmark)
    let ok = folder.startAccessingSecurityScopedResource()
    defer { if ok { folder.stopAccessingSecurityScopedResource() } }
    return try body(folder)
  }
}
