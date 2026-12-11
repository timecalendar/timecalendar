import { ResponsiveSheet } from "@timecalendar/design/components"
import type { WorkspaceEvent } from "../../types"
import { EventDetailBody } from "./EventDetailBody"
import { EventDetailTitleUI } from "./EventDetailTitleUI"
import { EventExamMenu } from "./EventExamMenu"

export type EventDetailSheetProps = {
  /** Kept after closing so the sheet does not empty during its exit. */
  event: WorkspaceEvent | null
  open: boolean
  onClose: () => void
  /**
   * Shows the local exam menu, backed by the workspace store. Off on the
   * read-only `/c/$token` pages.
   */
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
  return (
    <ResponsiveSheet
      open={open && event !== null}
      onClose={onClose}
      width={460}
      headerActions={
        editable && event?.examResolution ? (
          <EventExamMenu
            event={event}
            resolution={event.examResolution}
            occurrenceCount={occurrenceCount}
          />
        ) : undefined
      }
      title={event ? <EventDetailTitleUI event={event} /> : ""}
    >
      {event && (
        <EventDetailBody
          key={event.key}
          event={event}
          onCustomizeSubject={onCustomizeSubject}
        />
      )}
    </ResponsiveSheet>
  )
}
