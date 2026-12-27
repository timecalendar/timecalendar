import MailOutlineRounded from "@mui/icons-material/MailOutlineRounded"
import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import { ProviderButton } from "@timecalendar/design/components"
import type { SignInMethod } from "../data/accountSource"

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
        <ProviderButton
          key={method}
          href={hrefOf(method)}
          provider={method === "email" ? undefined : method}
          icon={<MailOutlineRounded />}
        >
          {t(`signIn.with.${method}`)}
        </ProviderButton>
      ))}
    </Stack>
  )
}
