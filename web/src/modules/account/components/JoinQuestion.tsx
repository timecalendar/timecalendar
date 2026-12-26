import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { JoiningSheet } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { keepsNothing } from "../business/accountState"
import { hasOnlyValues, isEmptySheet } from "../business/joiningSheet"
import { dayOf } from "../business/moments"
import { useAction } from "../business/useAction"
import type { Join } from "../business/useJoin"
import { useAccount } from "../data/accountContext"
import { CalendarOfBefore } from "./CalendarOfBefore"
import { ChoiceUI } from "./ChoiceUI"
import { ContentsLineUI } from "./ContentsLineUI"
import { IdentityLineUI } from "./IdentityLineUI"
import { NotKept } from "./NotKept"

export type JoinQuestionProps = {
  sheet: JoiningSheet
  join: Join
  /** Nothing changes. */
  onCancel: () => void
}

/** Whether the data of this browser goes into the account. */
export function JoinQuestion({ sheet, join, onCancel }: JoinQuestionProps) {
  const { t, i18n } = useTranslation("account")
  const { state, session, choosing } = useAccount()
  const { isRunning, run } = useAction()
  const { replaces, notKept } = sheet
  const onlyValues = hasOnlyValues(sheet)
  const replaced =
    replaces &&
    t("joining.replaces", { date: dayOf(replaces.savedAt, i18n.language) })
  const doNotAddHint = () => {
    if (!keepsNothing(state))
      return [t("joining.doNotAddHint"), replaced].filter(Boolean).join(" ")
    // The first time, this data is the calendar of before: it stays in its place.
    return t(
      join.isJoinedBefore
        ? "joining.doNotAddHintUnsaved"
        : "joining.doNotAddHintBefore",
    )
  }
  return (
    <Stack spacing={4}>
      <Stack spacing={2}>
        {session.identity && <IdentityLineUI identity={session.identity} />}
        {!isEmptySheet(sheet) && (
          <ContentsLineUI
            title={t("joining.onDevice")}
            contents={sheet.onDevice}
          />
        )}
        {sheet.account === "full" ? (
          <ContentsLineUI
            title={t("joining.inAccount")}
            contents={sheet.inAccount}
          />
        ) : (
          <Typography>
            {t(
              join.isJoinedBefore && !isEmptySheet(sheet)
                ? "joining.accountLost"
                : "joining.accountEmpty",
            )}
          </Typography>
        )}
        {notKept.length > 0 && <NotKept differences={notKept} />}
        {isEmptySheet(sheet) && <CalendarOfBefore />}
        {!isEmptySheet(sheet) && (
          <Typography sx={{ fontStyle: "italic" }}>
            {t("joining.shared")}
          </Typography>
        )}
      </Stack>
      {isEmptySheet(sheet) ? (
        <Stack spacing={2}>
          <AppButton
            fullWidth
            disabled={isRunning}
            onClick={() => void join.answer("add")}
          >
            {t("joining.useAccount")}
          </AppButton>
          {!join.isJoinedBefore && (
            <AppButton
              fullWidth
              variant="outlined"
              disabled={isRunning}
              onClick={() => void run(() => choosing.begin(join.cancel))}
            >
              {t("joining.tryAnother")}
            </AppButton>
          )}
        </Stack>
      ) : (
        <Stack spacing={3}>
          <ChoiceUI
            hint={t(
              notKept.length > 0 ? "joining.addHintNotKept" : "joining.addHint",
            )}
            disabled={isRunning}
            onClick={() => void join.answer("add")}
          >
            {t(onlyValues ? "joining.continue" : "joining.add")}
          </ChoiceUI>
          <ChoiceUI
            variant="outlined"
            hint={doNotAddHint()}
            disabled={isRunning}
            onClick={() => void join.answer("doNotAdd")}
          >
            {/* A page that keeps nothing sets nothing aside. */}
            {t(
              onlyValues && !keepsNothing(state)
                ? "joining.setAside"
                : "joining.doNotAdd",
            )}
          </ChoiceUI>
          <ChoiceUI
            variant="text"
            hint={t(
              join.isJoinedBefore
                ? "joining.nothingChanges"
                : "joining.cancelHint",
            )}
            disabled={isRunning}
            onClick={onCancel}
          >
            {t("cancel")}
          </ChoiceUI>
        </Stack>
      )}
    </Stack>
  )
}
