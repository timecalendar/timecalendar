import Foundation

/// What the watch app holds, and the only writer of the stored file. Call it from one queue.
///
/// A document that cannot be written stays here, so the open app shows it, and each new occasion
/// tries to write it again.
public final class DocumentKeeper {
  /// What the app shows.
  public struct Holding: Equatable, Sendable {
    public fileprivate(set) var document: WatchDocument?
    /// The stored file cannot be read before the first unlock that follows a restart.
    public fileprivate(set) var isLocked = false
    /// The iPhone sent a document that this version of the app does not know.
    public fileprivate(set) var needsUpdate = false

    public init() {}
  }

  /// What the iPhone is told about the stored document.
  public enum Kept: Equatable, Sendable {
    /// The file is locked: say nothing, so that the iPhone keeps the last answer.
    case unknown
    case nothing
    case revision(Int64)
  }

  public private(set) var holding = Holding()
  public private(set) var kept = Kept.unknown

  private let file: DocumentFile?
  private var hasReadFile = false
  /// Received, and not in the file.
  private var unsaved: Data?

  /// `file` is null in a build without the App Group.
  public init(_ file: DocumentFile?) {
    self.file = file
  }

  /// At the start, and each time that the app opens. The answer is true when the file changed.
  @discardableResult
  public func refresh() -> Bool {
    readFile()
    return save()
  }

  /// The answer is true when the file changed.
  @discardableResult
  public func receive(_ data: Data) -> Bool {
    readFile()
    switch Arrival(data, stored: holding.document) {
    case .keep(let document):
      holding.document = document
      holding.needsUpdate = false
      unsaved = data
    case .needsUpdate:
      holding.needsUpdate = true
    case .notNewer, .unreadable:
      break
    }
    return save()
  }

  private func readFile() {
    guard !hasReadFile else { return }
    let content = file?.content ?? .nothing
    holding.isLocked = content == .locked
    guard content != .locked else { return }
    hasReadFile = true
    kept = .nothing
    switch content {
    case .document(let stored):
      kept = .revision(stored.revision)
      // One that arrived while the file was locked wins only if it is newer.
      if let received = holding.document, received.revision > stored.revision { return }
      holding.document = stored
      unsaved = nil
    case .newerVersion:
      holding.needsUpdate = holding.document == nil
    case .nothing, .locked, .unreadable:
      break
    }
  }

  /// Not before the file was read: what it holds could be newer.
  private func save() -> Bool {
    guard hasReadFile, let file, let unsaved, let document = holding.document else { return false }
    do {
      try file.write(unsaved)
    } catch {
      return false
    }
    self.unsaved = nil
    kept = .revision(document.revision)
    return true
  }
}
