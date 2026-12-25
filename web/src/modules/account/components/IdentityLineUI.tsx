import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import type { SignInIdentity } from "@timecalendar/client-core/sync"

export type IdentityLineUIProps = {
  identity: SignInIdentity
  /** The session is over: "You were signed in…". */
  hasEnded?: boolean
}

/** "You are signed in with Google: …", so that a wrong account is noticed. */
export function IdentityLineUI({
  identity: { method, address },
  hasEnded = false,
}: IdentityLineUIProps) {
  const { t } = useTranslation("account")
  return (
    <Typography sx={{ overflowWrap: "anywhere" }}>
      {address === null
        ? t(hasEnded ? "identity.hiddenEnded" : "identity.hidden")
        : t(hasEnded ? "identity.addressEnded" : "identity.address", {
            method,
            address,
          })}
    </Typography>
  )
}
