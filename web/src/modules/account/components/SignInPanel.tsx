import Alert from "@mui/material/Alert"
import Checkbox from "@mui/material/Checkbox"
import FormControlLabel from "@mui/material/FormControlLabel"
import Link from "@mui/material/Link"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useAccount } from "../data/accountContext"
import { SignInButtonsUI } from "./SignInButtonsUI"

export type SignInPanelProps = {
  /** What went wrong with the sign-in that just ended. */
  problem: "failed" | "unavailable" | null
}

/** Before signing in: what an account is, the box, and the three ways in. */
export function SignInPanel({ problem }: SignInPanelProps) {
  const { t } = useTranslation("account")
  const { session } = useAccount()
  const [stay, setStay] = useState(false)
  return (
    <Stack spacing={4}>
      {problem && <Alert severity="warning">{t(`signIn.${problem}`)}</Alert>}
      <Stack spacing={2}>
        <Typography>{t("signIn.worksWithout")}</Typography>
        <Typography>{t("signIn.whatItDoes")}</Typography>
      </Stack>
      <FormControlLabel
        control={
          <Checkbox
            checked={stay}
            onChange={(event) => setStay(event.target.checked)}
          />
        }
        label={t("signIn.stay")}
      />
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
