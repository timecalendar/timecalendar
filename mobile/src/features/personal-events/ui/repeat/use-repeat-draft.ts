import {
  choiceOfDraft,
  draftOf,
  type RepeatChoice,
  type RepeatDraft,
  type RepeatForm,
} from "@timecalendar/client-core/events"
import { useRef, useState } from "react"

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
  // A press can come before the page is drawn again: it counts with the one before it.
  const latest = useRef<RepeatChoice | null>(null)
  const draftFrom = (choice: RepeatChoice | null) =>
    draftOf(choice ?? formChoice, day)
  const draft = draftFrom(kept)
  return {
    draft,
    choice: choiceOfDraft(draft, day),
    /** For a press on "Appliquer": what was done last, drawn or not. */
    readChoice: () => choiceOfDraft(draftFrom(latest.current), day),
    /** Gives the choice that the change makes. */
    change: (parts: Partial<RepeatDraft>): RepeatChoice => {
      const next = { ...draftFrom(latest.current), ...parts }
      const { weekdays } = choiceOfDraft({ ...next, unit: "week" }, day)
      latest.current = { every: next.every, unit: next.unit, weekdays }
      setKept(latest.current)
      return choiceOfDraft(next, day)
    },
  }
}
