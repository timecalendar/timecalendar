import type { ReactElement, ReactNode } from "react"

/** The parts of the form of an event, for the layout of each system to place. */
export type PersonalEventLayoutProps = {
  eventColor: string
  /** A save or delete failure, shown above the form. */
  failure: string | undefined
  /** What the account says of this event, shown above the form. */
  notice: ReactNode
  title: ReactElement
  location: ReactElement
  start: ReactElement
  end: ReactElement
  /** What to know about these hours, under them. */
  timeNote: string | undefined
  /** How the event repeats, when it can. */
  repeat: {
    line: ReactElement
    notes: ReactElement | null
    /** Its end, once it repeats. */
    end: {
      line: ReactElement
      /** On iPhone, the row of its date or of its number. */
      value: ReactElement | null
      /** On iPhone, the row under it that ends the event with the classes. */
      lastClass: ReactElement | null
      note: ReactElement | null
    } | null
  } | null
  color: ReactElement
  notes: ReactElement
  /** Present for an event that exists: the form ends with it. */
  deletion:
    | { label: string; onPress: () => void; disabled: boolean }
    | undefined
}
