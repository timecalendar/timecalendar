import DevicesRounded from "@mui/icons-material/DevicesRounded"
import Alert from "@mui/material/Alert"
import Checkbox from "@mui/material/Checkbox"
import FormControlLabel from "@mui/material/FormControlLabel"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { EmptyState } from "@timecalendar/design/components"
import { useWorkspaceStore } from "@/modules/calendar/store/calendarStore"
import { useAccount } from "../data/accountContext"
import { SignInButtonsUI } from "./SignInButtonsUI"
import { WhatIsSaved } from "./WhatIsSaved"

export type SignInPanelProps = {
  /** What went wrong with the sign-in that just ended. */
  problem: "failed" | "unavailable" | null
  /** This browser already keeps the data for an account. */
  hasAccount?: boolean
}

/** What this browser holds comes back later. What it cannot save does not. */
const useHasData = () =>
  useWorkspaceStore(
    ({ storage, calendars, subjects, classMarks, personalEvents, tasks }) =>
      storage !== "blocked" &&
      [
        calendars,
        Object.keys(subjects),
        classMarks,
        personalEvents,
        tasks,
      ].some((list) => list.length > 0),
  )

/** Before signing in: what an account is, the box, and the three ways in. */
export function SignInPanel({ problem, hasAccount = false }: SignInPanelProps) {
  const { t } = useTranslation("account")
  const { session } = useAccount()
  const [stay, setStay] = useState(false)
  const hintId = useId()
  const hasHint = useHasData() && !hasAccount && !stay
  return (
    <Stack spacing={4}>
      {problem && <Alert severity="warning">{t(`signIn.${problem}`)}</Alert>}
      <EmptyState
        size="sheet"
        icon={<DevicesRounded />}
        title={t("signIn.title")}
        titleComponent="h3"
        description={t("signIn.optional")}
      />
      <Stack spacing={1}>
        <FormControlLabel
          control={
            <Checkbox
              checked={stay}
              onChange={(event) => setStay(event.target.checked)}
              slotProps={{
                input: { "aria-describedby": hasHint ? hintId : undefined },
              }}
            />
          }
          label={
            <>
              {t("signIn.stay")}{" "}
              <Typography
                component="span"
                variant="body2"
                sx={{ display: "block", color: "text.secondary" }}
              >
                {t("signIn.stayIf")}
              </Typography>
            </>
          }
        />
        {hasHint && (
          <Typography
            id={hintId}
            variant="body2"
            sx={{ color: "text.secondary" }}
          >
            {t("signIn.stayHint")}
          </Typography>
        )}
      </Stack>
      <SignInButtonsUI hrefOf={(method) => session.signInHref(method, stay)} />
      <WhatIsSaved />
    </Stack>
  )
}
