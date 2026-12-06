import { FetcherCalendarEvent } from "modules/fetch/models/event.model"
import { EventTransformPipe } from "modules/fetch/pipes/event-transform-pipe"

const EXPORTED_LINE_PREFIXES = [
  "(Exported",
  "(Modifié le",
  "Exporté via",
  "(Exporté le",
]

const isExportedLine = (line: string): boolean =>
  line.startsWith("(Exported") ||
  line.startsWith("(Modifié le") ||
  line.startsWith("Exporté via") ||
  line.startsWith("(Exporté le")

const removeExportedAtPipe: EventTransformPipe = (
  event: FetcherCalendarEvent,
) => {
  const { description } = event
  if (!description) return event

  let hasCandidate = false
  for (let i = 0; i < EXPORTED_LINE_PREFIXES.length; i++) {
    if (description.includes(EXPORTED_LINE_PREFIXES[i])) {
      hasCandidate = true
      break
    }
  }
  if (!hasCandidate) return event

  const lines = description.split("\n")
  let changed = false
  const kept: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (isExportedLine(line)) {
      changed = true
    } else {
      kept.push(line)
    }
  }
  if (!changed) return event
  return { ...event, description: kept.join("\n") }
}

export default removeExportedAtPipe
