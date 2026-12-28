import Foundation

/// The words, hours and days of the watch, with the terms of the iPhone app.
///
/// They are written here, not asked to the system, which writes "Dec 1" where the Home screen of the
/// iPhone writes "1 Dec".
public struct WatchWords: Equatable, Sendable {
  let language: Language
  let timeZone: TimeZone
  let uses12HourClock: Bool

  /// As in the iPhone app, hours are "14:00" unless the student chose the 12-hour clock.
  public init(_ document: WatchDocument, uses12HourClock: Bool = false) {
    self.init(document.language, document.timeZone, uses12HourClock: uses12HourClock)
  }

  /// Before the first document, `language` is the one of the watch.
  public init(_ language: Language, _ timeZone: TimeZone, uses12HourClock: Bool = false) {
    self.language = language
    self.timeZone = timeZone
    self.uses12HourClock = uses12HourClock
  }

  /// What the student chose in the settings of the watch.
  public static var watchUses12HourClock: Bool {
    DateFormatter.dateFormat(fromTemplate: "j", options: 0, locale: .current)?.contains("a") ?? false
  }

  func say(_ french: String, _ english: String) -> String {
    language == .french ? french : english
  }

  // MARK: Hours

  /// "14:00", or "2:00 PM"
  public func hour(_ instant: Date) -> String { hour(instant, saysHalf: true) }

  func hour(_ instant: Date, saysHalf: Bool) -> String {
    let minutes = minuteOfDay(instant)
    let (hour, minute) = (minutes / 60, twoDigits(minutes % 60))
    guard uses12HourClock else { return "\(twoDigits(hour)):\(minute)" }
    let half = saysHalf ? (hour < 12 ? " AM" : " PM") : ""
    return "\(hour % 12 == 0 ? 12 : hour % 12):\(minute)\(half)"
  }

  /// From 7:00 to 18:59, each hour of the 12-hour clock comes once: "9:00" is in the morning.
  func isClearWithoutHalf(_ instant: Date) -> Bool {
    (7 * 60..<19 * 60).contains(minuteOfDay(instant))
  }

  private func minuteOfDay(_ instant: Date) -> Int {
    let localSeconds =
      instant.timeIntervalSince1970 + Double(timeZone.secondsFromGMT(for: instant))
    return Int((localSeconds / 60).rounded(.down).truncatingRemainder(dividingBy: 24 * 60))
  }

  /// "08:00 – 10:00"
  public func hours(_ event: WatchEvent) -> String {
    "\(hour(event.startsAt)) – \(hour(event.endsAt))"
  }

  /// "Jusqu’à 10:00"
  public func until(_ instant: Date) -> String {
    say("Jusqu’à \(hour(instant))", "Until \(hour(instant))")
  }

  /// "Fin 10:00", where the sentence has no place. The class is in progress, so it does not say
  /// AM or PM. VoiceOver says the sentence.
  public func shortUntil(_ instant: Date) -> String {
    "\(end) \(hour(instant, saysHalf: false))"
  }

  /// Before the hour of the end: "Fin 10:00"
  public var end: String { say("Fin", "Ends") }

  /// The length of a free period: "2 h de libre", "1 h 45 de libre", "1 h 45 min free"
  public func free(from: Date, to: Date) -> String {
    let minutes = Int(to.timeIntervalSince(from) / 60)
    let hours = "\(minutes / 60) h"
    guard minutes % 60 > 0 else { return say("\(hours) de libre", "\(hours) free") }
    return say(
      "\(hours) \(twoDigits(minutes % 60)) de libre", "\(hours) \(minutes % 60) min free")
  }

  private func twoDigits(_ number: Int) -> String { number < 10 ? "0\(number)" : "\(number)" }

  // MARK: Days

  /// "Demain", "Lundi", then "Lundi 21 déc." from seven days on.
  public func name(of day: Day, _ distance: DayDistance) -> String {
    switch distance {
    case .today: say("Aujourd’hui", "Today")
    case .tomorrow: say("Demain", "Tomorrow")
    case .thisWeek: weekday(day)
    case .later: "\(weekday(day)) \(date(day))"
    }
  }

  /// "Lundi 14 déc.", for the details of a class.
  public func fullName(of day: Day) -> String { name(of: day, .later) }

  /// "Toute la journée", or "Jusqu’au 28 déc." for several days.
  public func days(_ event: AllDayEvent) -> String {
    event.firstDay == event.lastDay
      ? allDay
      : say("Jusqu’au \(unbroken(event.lastDay))", "Through \(unbroken(event.lastDay))")
  }

  /// For the small shapes: "Mar." for tomorrow too, and "Lun. 21 déc." from seven days on.
  public func shortName(of day: Day, _ distance: DayDistance) -> String {
    distance == .later ? "\(shortWeekday(day)) \(date(day))" : shortWeekday(day)
  }

  /// "21 déc."
  public func date(_ day: Day) -> String {
    let months = say(
      "janv. févr. mars avr. mai juin juil. août sept. oct. nov. déc.",
      "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec")
    return "\(day.dayOfMonth) \(word(day.month - 1, in: months))"
  }

  /// The same in a sentence: "21" never ends a line without its month.
  private func unbroken(_ day: Day) -> String {
    date(day).replacingOccurrences(of: " ", with: "\u{A0}")
  }

  private func weekday(_ day: Day) -> String {
    word(
      day.weekday,
      in: say(
        "Dimanche Lundi Mardi Mercredi Jeudi Vendredi Samedi",
        "Sunday Monday Tuesday Wednesday Thursday Friday Saturday"))
  }

  private func shortWeekday(_ day: Day) -> String {
    word(
      day.weekday,
      in: say("Dim. Lun. Mar. Mer. Jeu. Ven. Sam.", "Sun Mon Tue Wed Thu Fri Sat"))
  }

  private func word(_ index: Int, in list: String) -> String {
    String(list.split(separator: " ")[index])
  }

  // MARK: One event

  public func title(_ title: String?) -> String {
    Self.written(title) ?? say("Sans titre", "Untitled")
  }

  /// The room as the school wrote it, or null when there is none.
  public func room(_ location: String?) -> String? { Self.written(location) }

  private static func written(_ text: String?) -> String? {
    let trimmed = text?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    return trimmed.isEmpty ? nil : trimmed
  }

  public var now: String { say("En cours", "Now") }
  public var exam: String { say("Examen", "Exam") }
  public var allDay: String { say("Toute la journée", "All day") }

  /// "3 cours", when several begin together.
  public func classes(_ count: Int) -> String {
    say("\(count) cours", count == 1 ? "1 class" : "\(count) classes")
  }

  /// "+1 autre cours"
  public func others(_ count: Int) -> String {
    count == 1
      ? say("+1 autre cours", "+1 more class")
      : say("+\(count) autres cours", "+\(count) more classes")
  }

  /// "2 tâches"
  public func tasks(_ count: Int) -> String {
    count == 1 ? say("1 tâche", "1 task") : say("\(count) tâches", "\(count) tasks")
  }

  // MARK: Messages

  /// With old data, the list does not say that there is no class: only that it knows of none.
  public func ending(_ ending: Ending, isOld: Bool = false) -> String {
    switch ending {
    case .noClass(let day) where isOld:
      say("Aucun cours connu jusqu’au \(unbroken(day))", "No known classes through \(unbroken(day))")
    case .noClass(let day):
      say("Aucun cours jusqu’au \(unbroken(day))", "No classes through \(unbroken(day))")
    case .openPhone: openPhone
    }
  }

  /// The same for the small shapes.
  public func shortEnding(_ ending: Ending) -> String {
    switch ending {
    case .noClass: say("Aucun cours", "No classes")
    case .openPhone: say("Ouvrez l’iPhone", "Open iPhone")
    }
  }

  /// At the end of a list that has classes.
  public func nothingElse(through day: Day) -> String {
    say("Rien d’autre jusqu’au \(unbroken(day))", "Nothing else through \(unbroken(day))")
  }

  public var openPhone: String {
    say("Ouvrez TimeCalendar sur l’iPhone", "Open TimeCalendar on your iPhone")
  }

  /// Said by VoiceOver for the sign of old data.
  public var oldData: String { say("données anciennes", "old data") }

  /// The full sentence of the app, with the day of the last news from the school.
  public func notUpdated(since instant: Date) -> String {
    let day = unbroken(Day(instant, in: timeZone))
    return say(
      "Vos cours ne sont plus mis à jour depuis le \(day)",
      "Your classes have not been updated since \(day)")
  }

  /// The same in a few words, above the next class: "Pas à jour depuis 5 j". The data is old after
  /// three days, so there are always several.
  public func age(since instant: Date, at now: Date) -> String {
    let days = Day(instant, in: timeZone).days(until: Day(now, in: timeZone))
    return say("Pas à jour depuis \(days)\u{A0}j", "Not updated for \(days)\u{A0}days")
  }

  /// Above the next class, when an event with wrong hours could be before it.
  public var hoursToCheck: String { say("Horaires à vérifier", "Check your schedule") }

  /// What to do about it.
  public func hoursNotRead(on day: Day) -> String {
    say(
      "Des horaires du \(unbroken(day)) n’ont pas pu être lus. Vérifiez ce jour dans l’app.",
      "Some hours on \(unbroken(day)) could not be read. Check that day in the app.")
  }

  public var locked: String { say("Montre verrouillée", "Watch locked") }
  var shortLocked: String { say("Verrouillée", "Locked") }

  /// The stored file gave an error. The app also tries again on its own.
  public var openAgain: String { say("Rouvrez TimeCalendar", "Open TimeCalendar again") }

  public var needsUpdate: String {
    say("Mettez à jour TimeCalendar sur la montre", "Update TimeCalendar on your watch")
  }

  /// The same in a few words, above the next class.
  public var updateNeeded: String { say("App à mettre à jour", "Update the app") }

  /// When the face cannot say what is next, and the watch app can.
  public var openApp: String { say("Ouvrez TimeCalendar", "Open TimeCalendar") }

  // MARK: The gallery of widgets

  public var nextClass: String { say("Prochain cours", "Next class") }

  public var aboutNextClass: String {
    say("Le prochain cours, sa salle et son heure.", "Your next class, its room and its time.")
  }
}
