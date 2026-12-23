import { ResponsiveSheet } from "@timecalendar/design/components"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import type { WorkspaceEvent } from "../../types"
import { EventDetailBody } from "./EventDetailBody"
import { EventDetailTitleUI } from "./EventDetailTitleUI"
import { EventOptionsMenu } from "./EventOptionsMenu"

export type EventDetailSheetProps = {
  /** Kept after closing so the sheet does not empty during its exit. */
  event: WorkspaceEvent | null
  open: boolean
  onClose: () => void
  /** Shows the options menu (Customize subject, exam), backed by the workspace store. */
  editable?: boolean
  /** Number of synced occurrences sharing the event's raw feed title. */
  occurrenceCount?: number
  /** Opens the subject editor for this event's subject. */
  onCustomizeSubject?: (event: WorkspaceEvent) => void
}

/** The details of one course, a dialog on desktop and a bottom sheet on phones. */
export function EventDetailSheet({
  event,
  open,
  onClose,
  editable = false,
  occurrenceCount = 1,
  onCustomizeSubject,
}: EventDetailSheetProps) {
  // An untitled course has no subject to customize.
  const customizeSubject =
    editable &&
    event &&
    onCustomizeSubject &&
    normalizeSubjectKey(event.originalTitle ?? event.title) !== ""
      ? () => onCustomizeSubject(event)
      : undefined
  const hasOptions =
    event !== null &&
    ((editable && event.examResolution !== undefined) ||
      customizeSubject !== undefined)
  return (
    <ResponsiveSheet
      open={open && event !== null}
      onClose={onClose}
      width={460}
      headerActions={
        event && hasOptions ? (
          <EventOptionsMenu
            event={event}
            resolution={editable ? event.examResolution : undefined}
            occurrenceCount={occurrenceCount}
            onCustomizeSubject={customizeSubject}
          />
        ) : undefined
      }
      title={event ? <EventDetailTitleUI event={event} /> : ""}
    >
      {event && (
        <EventDetailBody
          key={event.key}
          event={event}
          onEditSubject={customizeSubject}
        />
      )}
    </ResponsiveSheet>
  )
}
