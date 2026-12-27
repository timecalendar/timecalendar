import Foundation

/// The document in the App Group: the watch app writes it, and only the watch app. Its widget
/// reads it.
public struct DocumentFile: Sendable {
  public enum Content: Equatable, Sendable {
    /// The watch has received nothing yet.
    case nothing
    /// Not readable before the first unlock that follows a restart. It may hold classes.
    case locked
    case document(WatchDocument)
    /// Left by a newer watch app. Its revision is null when it cannot be read alone.
    case newerVersion(revision: Int64?)
    /// Read, but it is not a document. Its revision is null when it cannot be read alone.
    case unreadable(revision: Int64?)
    /// The disk gave an error: what the file holds is not known. The next read can succeed.
    case readFailed
  }

  let read: @Sendable () throws -> Data
  let write: @Sendable (Data) throws -> Void

  /// With another disk than the one of the watch, for the tests and the pictures.
  public init(
    read: @escaping @Sendable () throws -> Data,
    write: @escaping @Sendable (Data) throws -> Void = { _ in }
  ) {
    self.read = read
    self.write = write
  }

  public init(_ url: URL) {
    self.init(
      read: { try Data(contentsOf: url) },
      // Written beside it, then moved into place: the widget never sees half of it.
      write: { try $0.write(to: url, options: Self.writing) })
  }

  /// Null in a build without the App Group.
  public static let shared = AppGroup.folder.map {
    DocumentFile($0.appendingPathComponent("document.json"))
  }

  public var content: Content {
    let data: Data
    do {
      data = try read()
    } catch CocoaError.fileReadNoSuchFile {
      return .nothing
    } catch CocoaError.fileReadNoPermission {
      return .locked
    } catch {
      return .readFailed
    }
    return switch Reading(data) {
    case .document(let document): .document(document)
    case .newerVersion(let revision): .newerVersion(revision: revision)
    case .unreadable: .unreadable(revision: Reading.revision(of: data))
    }
  }

  #if os(Linux)
    private static let writing: Data.WritingOptions = .atomic
  #else
    private static let writing: Data.WritingOptions = [
      .atomic, .completeFileProtectionUntilFirstUserAuthentication,
    ]
  #endif
}

/// The folder that the watch app and its widget share.
enum AppGroup {
  /// `app.plugin.js` writes the name in both `Info.plist`.
  static let folder: URL? = {
    #if os(Linux)
      nil
    #else
      (Bundle.main.object(forInfoDictionaryKey: "TCScheduleWidgetAppGroup") as? String)
        .flatMap { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) }
    #endif
  }()
}
