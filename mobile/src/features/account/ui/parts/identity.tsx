import { useTranslation } from "react-i18next"

import { ListRow, ListSection } from "@/design"
import { useAccount } from "@/features/account/data"
import { accountPart, SIGNED_IN } from "@/features/account/ui/account-part"
import { getIdentityText } from "@/features/account/ui/shared/identity-text"

// T25. The method and the address, always on top once signed in.
function Identity() {
  const { t } = useTranslation()
  const { identity } = useAccount()
  if (!identity) return null
  return (
    <ListSection>
      <ListRow label={getIdentityText(identity, t)} testID="account-identity" />
    </ListSection>
  )
}

export const identityPart = accountPart(
  "identity",
  ["joining", ...SIGNED_IN],
  Identity,
)
