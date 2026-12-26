import {
  choiceOfDraft,
  draftOf,
  type RepeatChoice,
  type RepeatDraft,
  type RepeatForm,
} from "@timecalendar/client-core/events"
import { useState } from "react"

/**
 * What the page "Personnaliser" shows and gives. Until the student touches it, it follows
 * the form, which can change under it: another device writes, or the date moves.
 */
export function useRepeatDraft({
  choice: formChoice,
  day,
}: Pick<RepeatForm, "choice" | "day">) {
  // The days stay in it while another unit is tried. The day of the start alone is no
  // day picked by hand, so it goes with the start here too.
  const [kept, setKept] = useState<RepeatChoice | null>(null)
  const draft = draftOf(kept ?? formChoice, day)
  return {
    draft,
    choice: choiceOfDraft(draft, day),
    /** Gives the choice that the change makes. */
    change: (parts: Partial<RepeatDraft>): RepeatChoice => {
      const next = { ...draft, ...parts }
      const { weekdays } = choiceOfDraft({ ...next, unit: "week" }, day)
      setKept({ every: next.every, unit: next.unit, weekdays })
      return choiceOfDraft(next, day)
    },
  }
}
