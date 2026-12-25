import Alert from "@mui/material/Alert"
import Checkbox from "@mui/material/Checkbox"
import FormControlLabel from "@mui/material/FormControlLabel"
import Link from "@mui/material/Link"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useId } from "react"
import { useTranslation } from "react-i18next"
import { useWorkspaceStore } from "@/modules/calendar/store/calendarStore"
import { useAccount, useAccountSheet } from "../data/accountContext"
import { SignInButtonsUI } from "./SignInButtonsUI"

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
  const { stay, setStay } = useAccountSheet()
  const hintId = useId()
  const hasHint = useHasData() && !hasAccount && !stay
  return (
    <Stack spacing={4}>
      {problem && <Alert severity="warning">{t(`signIn.${problem}`)}</Alert>}
      <Stack spacing={2}>
        <Typography>{t("signIn.worksWithout")}</Typography>
        <Typography>{t("signIn.whatItDoes")}</Typography>
      </Stack>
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
          label={t("signIn.stay")}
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
      <Stack spacing={2} sx={{ color: "text.secondary" }}>
        {(["saved", "own"] as const).map((part) => (
          <Typography key={part} variant="body2">
            <strong>{t(`signIn.${part}Title`)}</strong> {t(`signIn.${part}`)}
          </Typography>
        ))}
        <Typography variant="body2">{t("signIn.servers")}</Typography>
        <Typography variant="body2">{t("signIn.deletable")}</Typography>
        <Link href="/privacy-policy" variant="body2">
          {t("signIn.privacy")}
        </Link>
      </Stack>
    </Stack>
  )
}
