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
    /// The disk gave an error. The next `refresh` can succeed.
    public fileprivate(set) var hasReadFailed = false
    /// The iPhone sent a document that this version of the app does not know.
    public fileprivate(set) var needsUpdate = false

    public init() {}
  }

  /// What the iPhone is told about the stored document.
  public enum Kept: Equatable, Sendable {
    /// The file was not read: say nothing, so that the iPhone keeps the last answer.
    case unknown
    case nothing
    case revision(Int64)
  }

  public private(set) var holding = Holding()
  public private(set) var kept = Kept.unknown

  private let file: DocumentFile?
  private var hasReadFile = false
  /// Received before the file was read, in order. What the file holds could be newer, or could say
  /// that the timetable was erased, so nothing of it is shown or written.
  private var waiting: [Data] = []
  /// The newest revision of the file and of what was received.
  private var newest: Int64?
  /// The highest revision that this version of the app does not know.
  private var newestUnknown: Int64?
  /// Received, and not in the file.
  private var unsaved: (data: Data, revision: Int64)?

  /// `file` is null in a build without the App Group.
  public init(_ file: DocumentFile?) {
    self.file = file
  }

  /// At the start, and each time that the app opens. The answer is true when the file changed.
  @discardableResult
  public func refresh() -> Bool {
    readFile()
    guard hasReadFile else { return false }
    waiting.forEach(take)
    waiting = []
    return save()
  }

  /// The answer is true when the file changed.
  @discardableResult
  public func receive(_ data: Data) -> Bool {
    // The same one can come by three ways.
    if !waiting.contains(data) { waiting.append(data) }
    return refresh()
  }

  private func readFile() {
    guard !hasReadFile else { return }
    let content = file?.content ?? .nothing
    holding.isLocked = content == .locked
    holding.hasReadFailed = content == .readFailed
    switch content {
    case .locked, .readFailed:
      return
    case .document(let stored):
      holding.document = stored
      newest = stored.revision
    case .newerVersion(let revision):
      holding.needsUpdate = true
      newest = revision
      newestUnknown = revision
    case .unreadable(let revision):
      // One less: the same document, sent again, repairs the file.
      newest = revision.map { max($0, 1) - 1 }
    case .nothing:
      break
    }
    hasReadFile = true
    kept = newest.map(Kept.revision) ?? .nothing
  }

  private func take(_ data: Data) {
    switch Arrival(data, stored: newest) {
    case .keep(let document):
      holding.document = document
      if document.revision > newestUnknown ?? .min { holding.needsUpdate = false }
      newest = document.revision
      unsaved = (data, document.revision)
    case .needsUpdate:
      let revision = Reading.revision(of: data)
      if let revision, let newest, revision <= newest { return }
      holding.needsUpdate = true
      newestUnknown = [newestUnknown, revision].compactMap { $0 }.max()
    case .notNewer, .unreadable:
      break
    }
  }

  private func save() -> Bool {
    guard let file, let unsaved else { return false }
    do {
      try file.write(unsaved.data)
    } catch {
      return false
    }
    self.unsaved = nil
    kept = .revision(unsaved.revision)
    return true
  }
}
