import Stack from "@mui/material/Stack"
import { isLoginCode } from "@timecalendar/client-core/import-recovery"
import { useRef } from "react"
import type { FormHelpers, SchoolOption } from "../../types"
import { LinkHelp } from "../LinkRecovery/LinkHelp"
import { useLinkImport } from "../LinkRecovery/useLinkImport"
import type { CalendarAddedHandler } from "./addCalendarTab"
import { IcalForm, type IcalFormFields, type IcalFormValues } from "./IcalForm"
import { useImportTarget } from "./replacedCalendar"

/** Imports a calendar from an iCal link, optionally for a picked school. */
export function IcalImport({
  onDone,
  school,
}: {
  onDone: CalendarAddedHandler
  school?: SchoolOption
}) {
  const { replaced } = useImportTarget()
  const form = useRef<FormHelpers<IcalFormFields>>(null)
  const { start, pending } = useLinkImport({
    onDone,
    // Behind the recovery step, the form keeps what was typed: not a login code.
    onFailed: ({ pasted: { url } }) => {
      if (!url) form.current?.reset((typed) => ({ ...typed, url }))
    },
    onError: (message) => form.current?.setError("root", { message }),
  })

  const submit = (
    values: IcalFormValues,
    helpers: FormHelpers<IcalFormFields>,
  ) => {
    form.current = helpers
    // The form stays behind the recovery step.
    if (isLoginCode(values.name))
      helpers.reset((typed) => ({ ...typed, name: "" }))
    void start({
      ...values,
      schoolId: school?.id,
      schoolName: school?.name,
      assistant: school?.assistantSlug,
    })
  }

  return (
    <Stack spacing={4}>
      <LinkHelp assistant={school?.assistantSlug} />
      <IcalForm
        autoFocus={!school}
        linkOnly={replaced !== null}
        pending={pending}
        onSubmit={submit}
      />
    </Stack>
  )
}
