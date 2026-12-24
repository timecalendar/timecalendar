import Apple from "@mui/icons-material/Apple"
import Google from "@mui/icons-material/Google"
import MailOutlineRounded from "@mui/icons-material/MailOutlineRounded"
import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import type { SignInMethod } from "../data/accountSource"

const ICONS = {
  google: <Google />,
  apple: <Apple />,
  email: <MailOutlineRounded />,
}

/** Apple comes first on an iPhone, Google first elsewhere. */
const methodsInOrder = (): SignInMethod[] =>
  navigator.userAgent.includes("iPhone")
    ? ["apple", "google", "email"]
    : ["google", "apple", "email"]

export type SignInButtonsUIProps = {
  hrefOf: (method: SignInMethod) => string
}

/** Three links of the same size to the sign-in page. */
export function SignInButtonsUI({ hrefOf }: SignInButtonsUIProps) {
  const { t } = useTranslation("account")
  return (
    <Stack spacing={2}>
      {methodsInOrder().map((method) => (
        <AppButton
          key={method}
          href={hrefOf(method)}
          variant="outlined"
          fullWidth
          startIcon={ICONS[method]}
        >
          {t(`signIn.with.${method}`)}
        </AppButton>
      ))}
    </Stack>
  )
}
