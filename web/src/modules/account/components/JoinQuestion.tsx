import CloudOutlined from "@mui/icons-material/CloudOutlined"
import LaptopRounded from "@mui/icons-material/LaptopRounded"
import Link from "@mui/material/Link"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { JoiningSheet } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { AppButton, RowCard, RowItem } from "@timecalendar/design/components"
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

export type JoinQuestionProps = { sheet: JoiningSheet; join: Join }

/**
 * Whether the data of this browser goes into the account. Closing the sheet is
 * the third answer: nothing changes.
 */
export function JoinQuestion({ sheet, join }: JoinQuestionProps) {
  const { t, i18n } = useTranslation("account")
  const { state, session, choosing } = useAccount()
  const { isRunning, run } = useAction()
  const tryAnother = () => void run(() => choosing.begin(join.cancel))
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
  const isEmpty = isEmptySheet(sheet)
  return (
    <Stack spacing={5}>
      {session.identity && (
        <IdentityLineUI
          identity={session.identity}
          action={
            !isEmpty &&
            !join.isJoinedBefore && (
              <Link
                component="button"
                variant="body2"
                disabled={isRunning}
                onClick={tryAnother}
              >
                {t("joining.change")}
              </Link>
            )
          }
        />
      )}
      {isEmpty ? (
        <>
          <Typography sx={{ color: "text.secondary", textAlign: "center" }}>
            {t("joining.emptyHelp")}
          </Typography>
          <CalendarOfBefore />
        </>
      ) : (
        <Stack spacing={3}>
          <RowCard>
            <RowItem
              icon={<LaptopRounded />}
              title={t("joining.onDevice")}
              hint={
                <ContentsLineUI
                  contents={sheet.onDevice}
                  empty={t("joining.nothing")}
                />
              }
            />
            <RowItem
              icon={<CloudOutlined />}
              title={t("joining.inAccount")}
              hint={
                sheet.account === "full" ? (
                  <ContentsLineUI
                    contents={sheet.inAccount}
                    empty={t("joining.empty")}
                  />
                ) : (
                  t(
                    join.isJoinedBefore
                      ? "joining.accountLost"
                      : "joining.empty",
                  )
                )
              }
            />
          </RowCard>
          {notKept.length > 0 && <NotKept differences={notKept} />}
        </Stack>
      )}
      {isEmpty ? (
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
              onClick={tryAnother}
            >
              {t("joining.tryAnother")}
            </AppButton>
          )}
        </Stack>
      ) : (
        <Stack spacing={3}>
          <ChoiceUI
            hint={t(
              notKept.length > 0 ? "joining.addErases" : "joining.addHint",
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
        </Stack>
      )}
    </Stack>
  )
}
