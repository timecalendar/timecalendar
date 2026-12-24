import type { HiddenEventsSet } from "@/features/class-marks/data"

// The set as one text: a value that a list can compare and wait on.

export const encodeHiddenEvents = ({
  uidHiddenEvents,
  namedHiddenEvents,
}: HiddenEventsSet): string =>
  JSON.stringify({ uidHiddenEvents, namedHiddenEvents })

export const parseHiddenEvents = (text: string): HiddenEventsSet =>
  JSON.parse(text) as HiddenEventsSet
