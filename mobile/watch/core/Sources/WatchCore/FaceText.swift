import Foundation

/// The answer of `Face` in words, ready to draw in each shape.
public struct FaceText: Equatable, Sendable {
  /// The hour alone: the one it begins, or the one it ends when `isEnd`.
  public private(set) var hour: String?
  public private(set) var isEnd = false
  /// The hour with what it means: "08:00", "Jusqu’à 10:00", "Demain 08:00"
  public private(set) var when: String?
  /// The day when it is not today, for the small shapes: "Mar."
  public private(set) var shortDay: String?
  /// What the hour alone would not say in the small shapes, the longest first: its day when it is
  /// not today ("Lun. 21 déc.", then "21 déc."), or that it is the end ("Fin").
  public private(set) var notes: [String] = []
  public private(set) var name: String?
  /// The room of the rectangle.
  public private(set) var room: String?
  public private(set) var isExam = false
  /// "Examen", for an exam.
  public private(set) var exam: String?
  /// "+1 autre cours", when others begin at the same minute.
  public private(set) var others: String?
  /// "2 cours", when several begin at the same minute. The small shapes show it in place of the room.
  public private(set) var together: String?
  /// The beginnings of the room, the longest first, for when the whole one does not fit:
  /// "Amphi 2, Bâtiment…", then "Amphi 2…".
  private(set) var roomCuts: [String] = []
  /// From 7:00 to 18:59, each hour of the 12-hour clock comes once.
  private var isClearWithoutHalf = false
  /// Instead of all the rest, when there is no class to show.
  public private(set) var message: String?
  /// The same for the small shapes.
  public private(set) var shortMessage: String?
  /// One sentence for VoiceOver.
  public private(set) var spoken = ""
  /// The same without the name and the room, while the watch hides them. The rest stays visible.
  public private(set) var spokenInPrivate = ""

  public init(_ face: Face, _ words: WatchWords) {
    switch face.content {
    case .justStarted(let choice):
      describe(choice, words)
      let hour = words.hour(choice.event.startsAt)
      tell(hour, spoken: words.say("commencé à \(hour)", "started at \(hour)"))

    case .nextToday(let choice):
      describe(choice, words)
      let hour = words.hour(choice.event.startsAt)
      tell(hour, spoken: words.say("à \(hour)", "at \(hour)"))

    case .inProgress(let choice):
      describe(choice, words)
      let end = words.hour(choice.event.endsAt)
      tell(
        words.hour(choice.event.endsAt, saysHalf: false),
        spoken: words.say("jusqu’à \(end)", "until \(end)"))
      isEnd = true
      when = words.until(choice.event.endsAt)
      notes = [words.end]

    case .nextDay(let choice, let distance):
      describe(choice, words)
      let hour = words.hour(choice.event.startsAt)
      let day = Day(choice.event.startsAt, in: words.timeZone)
      let name = words.name(of: day, distance)
      tell(hour, spoken: words.say("\(name) à \(hour)", "\(name) at \(hour)"))
      when = "\(name) \(hour)"
      let shortDay = words.shortName(of: day, distance)
      self.shortDay = shortDay
      notes = distance == .later ? [shortDay, words.date(day)] : [shortDay]

    case .nothingAhead(let ending):
      self = FaceText(message: words.ending(ending), short: words.shortEnding(ending))
    }

    let visible = [
      spoken, exam, others.map { String($0.dropFirst()) },
      face.isOld ? words.oldData : nil, face.hasHoursToCheck ? words.hoursToCheck : nil,
    ]
    spoken = ([name, room] + visible).compactMap { $0 }.joined(separator: ", ")
    spokenInPrivate = visible.compactMap { $0 }.joined(separator: ", ")
  }

  /// A sentence in the place of a class.
  init(message: String, short: String) {
    self.message = message
    shortMessage = short
    spoken = message
    spokenInPrivate = message
  }

  /// "2:00" and "PM" for "2:00 PM": the small shapes put them on two lines.
  public var hourParts: (digits: String, half: String?)? {
    guard let parts = hour?.split(separator: " ").map(String.init), let digits = parts.first
    else { return nil }
    return (digits, parts.count > 1 ? parts[1] : nil)
  }

  /// What the small shapes put beside the hour, the longest first: the number of classes, or the
  /// room and its beginnings while the watch does not hide it.
  public func besideHour(isPrivate: Bool) -> [String] {
    if let together { return [together] }
    guard let room, !isPrivate else { return [] }
    return [room] + roomCuts
  }

  /// What can be above the hour in the circle when `besideHour` is below it, the most complete
  /// first. "PM" has only that place, which is also the one of the day: it leaves when the hour is
  /// clear without it. Empty: "PM" goes below, and nothing else does.
  public var aboveHour: [String?] {
    let withoutHalf: [String?] = notes.isEmpty ? [nil] : notes
    guard let half = hourParts?.half else { return withoutHalf }
    guard notes.isEmpty else { return isClearWithoutHalf ? withoutHalf : [] }
    // The number of classes fits beside "PM".
    return isClearWithoutHalf && together == nil ? [half, nil] : [half]
  }

  private mutating func describe(_ choice: Choice, _ words: WatchWords) {
    name = words.title(choice.event.title)
    room = words.room(choice.event.location)
    isExam = choice.event.isExam
    exam = isExam ? words.exam : nil
    roomCuts = room.map(Self.beginnings) ?? []
    isClearWithoutHalf = words.isClearWithoutHalf(choice.event.startsAt)
    if choice.others > 0 {
      others = words.others(choice.others)
      // The room of one of them would send the students of the others to the wrong place.
      together = words.classes(choice.others + 1)
    }
  }

  /// Cut between two words. "Amphi…" and "Salle de…" say nothing: a beginning has a digit, or two
  /// words and a last one of four letters, or the capital of "Amphi A…".
  private static func beginnings(of room: String) -> [String] {
    func isBreak(_ character: Character) -> Bool {
      character.isWhitespace || character == "," || character == ";"
    }
    func isWritten(_ character: Character) -> Bool { character.isLetter || character.isNumber }

    var cuts: [String] = []
    // No small shape has the place for 40 characters.
    for end in room.indices.prefix(40) where isBreak(room[end]) {
      var beginning = room[..<end]
      // Nothing that separates before the "…", such as the "-" of "Amphi 2 - Bâtiment A".
      while let last = beginning.last, !isWritten(last), !")]".contains(last) {
        beginning.removeLast()
      }
      let words = beginning.split(whereSeparator: isBreak).filter { $0.contains(where: isWritten) }
      let last = words.last?.filter(\.isLetter) ?? ""
      let isName = last.count >= 4 || (last.count == 1 && last.allSatisfy(\.isUppercase))
      guard (words.count > 1 && isName) || beginning.contains(where: \.isNumber) else { continue }
      let cut = String(beginning) + "…"
      if cuts.last != cut { cuts.append(cut) }
    }
    return cuts.reversed()
  }

  private mutating func tell(_ hour: String, spoken: String) {
    self.hour = hour
    when = hour
    self.spoken = spoken
  }
}

extension WatchWords {
  /// One sentence of VoiceOver for a card of the list. `day` is for a card that names its day.
  public func spoken(
    _ event: WatchEvent, isInProgress: Bool, others: Int = 0, day: String? = nil,
    isOld: Bool = false
  ) -> String {
    let (start, end) = (hour(event.startsAt), hour(event.endsAt))
    return [
      isInProgress ? now : nil,
      title(event.title),
      room(event.location),
      day,
      say("de \(start) à \(end)", "from \(start) to \(end)"),
      event.isExam ? exam : nil,
      others > 0 ? String(self.others(others).dropFirst()) : nil,
      event.tasksLeft > 0 ? tasks(event.tasksLeft) : nil,
      isOld ? oldData : nil,
    ].compactMap { $0 }.joined(separator: ", ")
  }

  /// The same for an event of a whole day. `days` is what its card says of its days.
  public func spoken(_ event: AllDayEvent, days: String, others: Int = 0, isOld: Bool = false)
    -> String
  {
    [
      title(event.title),
      room(event.location),
      days,
      event.isExam ? exam : nil,
      others > 0 ? "+\(others)" : nil,
      event.tasksLeft > 0 ? tasks(event.tasksLeft) : nil,
      isOld ? oldData : nil,
    ].compactMap { $0 }.joined(separator: ", ")
  }
}
