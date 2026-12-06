import { FetcherCalendarEvent } from "modules/fetch/models/event.model"
import { EventTransformPipe } from "modules/fetch/pipes/event-transform-pipe"

const FILTERED_PREFIXES = [
  "TD",
  "Matière",
  "Salle",
  "Salles",
  "Type",
  "Promotions",
  "Enseignant",
  "Enseignants",
  "Absence",
  "Absent",
]

const TEACHER_REGEX = /^Enseignants? : (.*)/

const hyperplanningDescriptionPipe: EventTransformPipe = (
  event: FetcherCalendarEvent,
) => {
  const { description } = event
  if (!description) return event

  const lines = description.split("\n")
  const keptLines: string[] = []
  let teachers: string[] | null = null
  let canceled = false

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    let filtered = false
    for (let p = 0; p < FILTERED_PREFIXES.length; p++) {
      if (line.startsWith(FILTERED_PREFIXES[p])) {
        filtered = true
        break
      }
    }
    if (!filtered) {
      keptLines.push(line)
    } else {
      if (line.startsWith("Enseignant")) {
        const matches = TEACHER_REGEX.exec(line)
        if (matches?.[1]) {
          if (!teachers) teachers = [...event.teachers]
          const parts = matches[1].split(",")
          for (let j = 0; j < parts.length; j++) teachers.push(parts[j])
        }
      } else if (line.startsWith("Absence") || line.startsWith("Absent")) {
        canceled = true
      }
    }
  }

  return {
    ...event,
    description: keptLines.join("\n"),
    teachers: teachers ?? event.teachers,
    fields: canceled ? { ...event.fields, canceled: true } : event.fields,
  }
}

export default hyperplanningDescriptionPipe
