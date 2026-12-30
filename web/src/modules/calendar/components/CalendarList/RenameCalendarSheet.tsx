import type { TFunction } from "i18next"
import { lazy, Suspense, useId, useRef } from "react"
import { useTranslation } from "react-i18next"
import {
  AppButton,
  ResponsiveSheet,
  SheetAnswers,
} from "@timecalendar/design/components"
import { useRenameCalendarMutation } from "../../data/queries/calendars"
import { openWorkspace, workspaceActions } from "../../store/calendarStore"
import type { SavedCalendar } from "../../types"

const RenameCalendarForm = lazy(() =>
  import("./RenameCalendarForm").then((m) => ({
    default: m.RenameCalendarForm,
  })),
)

const renameErrorMessage = (error: unknown, t: TFunction<"calendar">) =>
  error instanceof Error && !(error instanceof TypeError) && error.message
    ? error.message
    : t("calendarList.renameSheet.errorFallback")

export type RenameCalendarSheetProps = {
  /** The calendar to rename; null while the sheet is closed. */
  calendar: SavedCalendar | null
  onClose: () => void
  /**
   * Saves the name in this browser. `isShared`: the server has it too, for
   * everyone. Without that, the sheet stays open when it is refused.
   */
  onRenamed: (id: string, name: string, isShared: boolean) => Promise<void>
}

/**
 * Renames a calendar. Without an account, on the server first, which gives the
 * name to keep here. In an account the name is the student's own, for their
 * devices only: it never goes to the calendar that others share.
 */
export function RenameCalendarSheet({
  calendar,
  onClose,
  onRenamed,
}: RenameCalendarSheetProps) {
  const { t } = useTranslation("calendar")
  const formId = useId()
  const mutation = useRenameCalendarMutation()
  const submitting = useRef(false)

  const close = () => {
    if (submitting.current || mutation.isPending) return
    mutation.reset()
    onClose()
  }

  const error =
    calendar && mutation.isError && mutation.variables?.token === calendar.token
      ? renameErrorMessage(mutation.error, t)
      : null

  return (
    <ResponsiveSheet
      open={calendar !== null}
      onClose={close}
      dismissDisabled={mutation.isPending}
      title={t("calendarList.renameSheet.title")}
      width={420}
      actions={
        <SheetAnswers
          cancel={
            <AppButton
              variant="text"
              onClick={close}
              disabled={mutation.isPending}
            >
              {t("calendarList.renameSheet.cancel")}
            </AppButton>
          }
        >
          <AppButton type="submit" form={formId} loading={mutation.isPending}>
            {t("calendarList.renameSheet.save")}
          </AppButton>
        </SheetAnswers>
      }
    >
      {calendar && (
        <Suspense fallback={null}>
          <RenameCalendarForm
            key={calendar.id}
            formId={formId}
            defaultName={calendar.name}
            pending={mutation.isPending}
            error={error}
            onSubmit={({ name }) => {
              if (submitting.current || mutation.isPending) return
              submitting.current = true
              void openWorkspace().then(async ({ backend }) => {
                // Before the server has a name that this page cannot save.
                if (workspaceActions.refuseWhenOutdated()) {
                  submitting.current = false
                  return
                }
                if (backend.account) {
                  await onRenamed(calendar.id, name, false)
                  submitting.current = false
                  return
                }
                mutation.mutate(
                  { token: calendar.token, name },
                  {
                    onSuccess: ({ name: serverName }) => {
                      void onRenamed(calendar.id, serverName, true)
                      mutation.reset()
                    },
                    onSettled: () => {
                      submitting.current = false
                    },
                  },
                )
              })
            }}
          />
        </Suspense>
      )}
    </ResponsiveSheet>
  )
}
