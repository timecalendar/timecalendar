import Foundation

/// When the face changes, and what it shows from each of these instants.
public struct FaceTimeline: Equatable, Sendable {
  public struct Entry: Equatable, Sendable {
    public let date: Date
    public let face: Face
  }

  public static let longest = 60

  /// The first one is now. Two neighbours never show the same.
  public let entries: [Entry]
  /// When the system must ask for the next entries, before these ones end.
  public let askAgainAt: Date

  public init(from now: Date, _ document: WatchDocument?) {
    var entries = [Entry(date: now, face: Face(at: now, document))]
    var instant = now
    while entries.count < Self.longest, let next = document?.nextInstant(after: instant) {
      let face = Face(at: next, document)
      if face != entries.last?.face { entries.append(Entry(date: next, face: face)) }
      instant = next
    }
    self.entries = entries

    let aDayLater = now + 24 * 60 * 60
    let halfway = entries.count > 1 ? entries[entries.count / 2].date : aDayLater
    askAgainAt = min(halfway, aDayLater)
  }
}

extension WatchDocument {
  /// The next instant when the face could change. Null when it never changes again.
  func nextInstant(after now: Date) -> Date? {
    var instants = events.flatMap { [$0.startsAt, $0.stopsBeingNew, $0.endsAt] }
    instants.append(day(of: through).start(in: timeZone))
    if let becomesOldAt { instants.append(becomesOldAt) }
    guard instants.contains(where: { $0 > now }) else { return nil }

    instants.append(day(of: now).adding(1).start(in: timeZone))
    return instants.filter { $0 > now }.min()
  }
}
