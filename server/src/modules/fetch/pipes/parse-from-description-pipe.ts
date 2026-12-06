import { FetcherCalendarEvent } from "modules/fetch/models/event.model"

type ParsableFields = "title" | "teachers"

type FieldToParse = {
  field: ParsableFields
  regex: RegExp
  removeFromDescription?: boolean
}

export const parseFromDescriptionPipe =
  (fieldsToParse: FieldToParse[]) => (event: FetcherCalendarEvent) => {
    if (!event.description) return event

    let lines = event.description.split("\n")
    let title: string | undefined
    let teachers: string[] | undefined
    let removedAny = false

    for (let f = 0; f < fieldsToParse.length; f++) {
      const { field, regex, removeFromDescription } = fieldsToParse[f]
      let removed: Set<string> | null = null
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        const match = regex.exec(line)
        if (!match) continue
        const matchingText = match[1] || match[0]

        if (field === "title") title = matchingText
        if (field === "teachers") {
          if (!teachers) teachers = []
          teachers.push(matchingText)
        }
        if (removeFromDescription) {
          if (!removed) removed = new Set<string>()
          removed.add(line)
        }
      }
      if (removed) {
        removedAny = true
        lines = lines.filter((l) => !removed!.has(l))
      }
    }

    if (title === undefined && teachers === undefined && !removedAny) {
      return event
    }

    return {
      ...event,
      ...(title !== undefined ? { title } : {}),
      ...(teachers !== undefined ? { teachers } : {}),
      description: removedAny ? lines.join("\n") : event.description,
    } as FetcherCalendarEvent
  }
