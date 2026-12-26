import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { JoinResult } from "@timecalendar/client-core/sync"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { keepsNothing } from "../business/accountState"
import { countItems, haveNamedFields } from "../business/differences"
import { holdsNothing } from "../business/joiningSheet"
import { useReplacedDates } from "../business/markedDates"
import { useAccount, useAccountSheet } from "../data/accountContext"
import { CalendarOfBefore } from "./CalendarOfBefore"
import { ContentsLineUI } from "./ContentsLineUI"
import { DifferencesSheetUI } from "./DifferencesSheetUI"
import { IdentityLineUI } from "./IdentityLineUI"

/** The end of joining: what is here now, and which values were not kept. */
export function JoinedPanel({ result }: { result: JoinResult }) {
  const { t } = useTranslation("account")
  const { state, session } = useAccount()
  const sheet = useAccountSheet()
  const [comparing, setComparing] = useState(false)
  const said = useRef<HTMLDivElement>(null)
  // The button that was pressed is gone with its question.
  useEffect(() => said.current?.focus(), [])

  const { contents, differences } = result
  const done = holdsNothing(contents)
    ? "doneEmpty"
    : keepsNothing(state)
      ? "doneUnsaved"
      : "done"
  const replacedDates = useReplacedDates()
  const count = countItems(differences)
  const what = haveNamedFields(differences)
    ? "joining.differentSubjects"
    : "joining.differentItems"
  return (
    <Stack spacing={4}>
      <Stack spacing={1} sx={{ alignItems: "flex-start" }}>
        <Stack
          ref={said}
          role="status"
          tabIndex={-1}
          spacing={2}
          sx={{ outline: "none" }}
        >
          {/* It can be another person than the one who has just typed a password. */}
          {session.identity && <IdentityLineUI identity={session.identity} />}
          <Typography>{t(`joining.${done}`)}</Typography>
          <ContentsLineUI contents={contents} />
          {count > 0 && <Typography>{t(what, { count })}</Typography>}
          <CalendarOfBefore />
        </Stack>
        {count > 0 && (
          <AppButton variant="text" onClick={() => setComparing(true)}>
            {t("joining.compare")}
          </AppButton>
        )}
      </Stack>
      <AppButton onClick={sheet.close}>{t("joining.finish")}</AppButton>
      <DifferencesSheetUI
        open={comparing}
        differences={differences}
        replacedDates={replacedDates}
        onClose={() => setComparing(false)}
      />
    </Stack>
  )
}
