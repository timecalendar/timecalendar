import type { TimetableEvent } from "./types.ts"

/** A timed event between two local-time ISO strings (no `Z`). */
export function makeEvent(
  uid: string,
  start: string,
  end: string,
  overrides: Partial<TimetableEvent> = {},
): TimetableEvent {
  return {
    uid,
    title: uid,
    start: new Date(start),
    end: new Date(end),
    allDay: false,
    location: null,
    description: null,
    teachers: [],
    kind: "cm",
    color: "#e91e63",
    tags: [],
    ...overrides,
  }
}
