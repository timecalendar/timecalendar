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
  public private(set) var name: String?
  /// The room of the rectangle.
  public private(set) var room: String?
  public private(set) var isExam = false
  /// "+1 autre cours", when others begin at the same minute.
  public private(set) var others: String?
  /// What the small shapes put beside the hour: the room, the number of classes when several begin
  /// together, or nothing.
  public private(set) var small: String?
  /// Instead of all the rest, when there is no class to show.
  public private(set) var message: String?
  /// One sentence for VoiceOver.
  public private(set) var spoken = ""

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
      let hour = words.hour(choice.event.endsAt)
      tell(hour, spoken: words.say("jusqu’à \(hour)", "until \(hour)"))
      isEnd = true
      when = words.until(choice.event.endsAt)

    case .nextDay(let choice, let distance):
      describe(choice, words)
      let hour = words.hour(choice.event.startsAt)
      let day = Day(choice.event.startsAt, in: words.timeZone)
      let name = words.name(of: day, distance)
      tell(hour, spoken: words.say("\(name) à \(hour)", "\(name) at \(hour)"))
      when = "\(name) \(hour)"
      shortDay = words.shortName(of: day, distance)

    case .nothingAhead(let ending):
      message = words.ending(ending)
    }

    spoken = [
      message, name, room, spoken.isEmpty ? nil : spoken,
      isExam ? words.exam : nil,
      others.map { String($0.dropFirst()) },
      face.isOld ? words.oldData : nil,
    ].compactMap { $0 }.joined(separator: ", ")
  }

  private mutating func describe(_ choice: Choice, _ words: WatchWords) {
    name = words.title(choice.event.title)
    room = words.room(choice.event.location)
    isExam = choice.event.isExam
    if choice.others > 0 {
      others = words.others(choice.others)
      // The room of one of them would send the students of the others to the wrong place.
      small = words.classes(choice.others + 1)
    } else {
      small = room
    }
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
