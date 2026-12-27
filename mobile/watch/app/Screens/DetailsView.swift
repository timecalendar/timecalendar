import SwiftUI
import WatchCore

/// All that the document says of one event, in words.
struct Details {
  let name: String
  let room: String?
  let color: String
  let isExam: Bool
  /// "08:00 – 10:00", then "Lundi 14 déc."
  let hours: [String]
  let teachers: [String]
  let tasks: String?

  init(_ event: WatchEvent, _ document: WatchDocument, _ words: WatchWords) {
    name = words.title(event.title)
    room = words.room(event.location)
    color = event.color
    isExam = event.isExam
    hours = [words.hours(event), words.fullName(of: document.day(of: event.startsAt))]
    teachers = event.teachers
    tasks = event.tasksLeft > 0 ? words.tasks(event.tasksLeft) : nil
  }

  init(_ event: AllDayEvent, _ words: WatchWords) {
    name = words.title(event.title)
    room = words.room(event.location)
    color = event.color
    isExam = event.isExam
    hours =
      event.firstDay == event.lastDay
      ? [words.allDay, words.fullName(of: event.firstDay)]
      : [words.fullName(of: event.firstDay), words.days(event)]
    teachers = event.teachers
    tasks = event.tasksLeft > 0 ? words.tasks(event.tasksLeft) : nil
  }
}

/// The details of one event. Nothing is cut here.
struct DetailsView: View {
  let details: Details
  let words: WatchWords

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 8) {
        Card(color: details.color) {
          VStack(alignment: .leading, spacing: 2) {
            if details.isExam { ExamMark(words: words) }
            Text(verbatim: details.name)
              .font(.headline)
              .privacySensitive()
          }
          .padding(.vertical, 2)
        }
        if let room = details.room {
          line("mappin.and.ellipse", [room]).privacySensitive()
        }
        line("clock", details.hours)
        if !details.teachers.isEmpty {
          line("person", details.teachers).privacySensitive()
        }
        if let tasks = details.tasks { line("checklist", [tasks]) }
      }
      .padding(.bottom, 8)
    }
  }

  private func line(_ symbol: String, _ texts: [String]) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 6) {
      Image(systemName: symbol)
        .foregroundStyle(Color(.secondary))
        .frame(minWidth: 20)
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 0) {
        ForEach(Array(texts.enumerated()), id: \.offset) { Text(verbatim: $0.element) }
      }
    }
    .font(.body)
  }
}
