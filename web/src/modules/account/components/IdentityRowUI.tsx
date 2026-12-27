import { useTranslation } from "react-i18next"
import type { SignInIdentity } from "@timecalendar/client-core/sync"
import { RowItem } from "@timecalendar/design/components"
import { ProviderIconUI } from "./ProviderIconUI"

export type IdentityRowUIProps = {
  identity: SignInIdentity
  /** The session is over: "Google, signed out". */
  hasEnded?: boolean
}

/** Whose account this is, so that a wrong one is noticed. */
export function IdentityRowUI({
  identity: { method, address },
  hasEnded = false,
}: IdentityRowUIProps) {
  const { t } = useTranslation("account")
  return (
    <RowItem
      icon={<ProviderIconUI method={method} />}
      title={address ?? t("identity.hidden")}
      hint={t(hasEnded ? "identity.ended" : "identity.signedIn", { method })}
    />
  )
}
