import { newId, type PersonalEvent } from "@/features/personal-events/data"

import type { EventFormValues } from "./types"

// The new event of a form that is valid. `exportedAt` is "the moment this event was
// last written from this app" (its name comes from the Flutter export/backup lineage
// — not a created-at, D8). An edit saves only what changed: `changedEventFields`.
//
// String fields are trimmed; an empty trimmed location/description becomes
// undefined (the optional domain fields). Dates and the #RRGGBB color string
// pass through unchanged.
export function buildEventFromForm(values: EventFormValues): PersonalEvent {
  const location = values.location.trim()
  const description = values.description.trim()

  return {
    uid: newId(),
    title: values.title.trim(),
    color: values.color,
    startsAt: values.startsAt,
    endsAt: values.endsAt,
    exportedAt: new Date(),
    location: location.length > 0 ? location : undefined,
    description: description.length > 0 ? description : undefined,
  }
}
