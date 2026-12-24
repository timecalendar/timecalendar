import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import type { SignInIdentity } from "@timecalendar/client-core/sync"

/** "You are signed in with Google: …", so that a wrong account is noticed. */
export function IdentityLineUI({
  identity: { method, address },
}: {
  identity: SignInIdentity
}) {
  const { t } = useTranslation("account")
  return (
    <Typography sx={{ overflowWrap: "anywhere" }}>
      {address === null
        ? t("identity.hidden")
        : t("identity.address", { method, address })}
    </Typography>
  )
}
