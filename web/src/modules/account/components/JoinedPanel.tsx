import CheckRounded from "@mui/icons-material/CheckRounded"
import EventNoteRounded from "@mui/icons-material/EventNoteRounded"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { JoinResult } from "@timecalendar/client-core/sync"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  AppButton,
  EmptyState,
  RowCard,
  RowItem,
} from "@timecalendar/design/components"
import { keepsNothing } from "../business/accountState"
import { countItems, haveNamedFields } from "../business/differences"
import { holdsNothing } from "../business/joiningSheet"
import { useAccount, useAccountSheet } from "../data/accountContext"
import { CalendarOfBefore } from "./CalendarOfBefore"
import { ContentsLineUI } from "./ContentsLineUI"
import { DifferencesSheetUI } from "./DifferencesSheetUI"
import { IdentityRowUI } from "./IdentityRowUI"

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
  const count = countItems(differences)
  const what = haveNamedFields(differences)
    ? "joining.differentSubjects"
    : "joining.differentItems"
  return (
    <Stack spacing={5}>
      <Stack
        ref={said}
        role="status"
        tabIndex={-1}
        spacing={5}
        sx={{ outline: "none" }}
      >
        <EmptyState
          size="sheet"
          tone="success"
          icon={<CheckRounded />}
          title={t("joining.doneTitle")}
          titleComponent="h3"
          description={t(`joining.${done}`)}
        />
        <RowCard>
          {/* It can be another person than the one who has just typed a password. */}
          {session.identity && <IdentityRowUI identity={session.identity} />}
          {!holdsNothing(contents) && (
            <RowItem
              icon={<EventNoteRounded />}
              title={<ContentsLineUI contents={contents} empty="" />}
            />
          )}
        </RowCard>
        {count > 0 && <Typography>{t(what, { count })}</Typography>}
        <CalendarOfBefore />
      </Stack>
      {count > 0 && (
        <AppButton variant="outlined" onClick={() => setComparing(true)}>
          {t("joining.compare")}
        </AppButton>
      )}
      <AppButton onClick={sheet.close}>{t("joining.finish")}</AppButton>
      <DifferencesSheetUI
        open={comparing}
        differences={differences}
        onClose={() => setComparing(false)}
      />
    </Stack>
  )
}
