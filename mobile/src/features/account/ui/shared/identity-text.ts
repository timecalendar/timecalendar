import type { SignInIdentity } from "@timecalendar/client-core/sync"
import type { TFunction } from "i18next"

/** Who is signed in. Apple can hide the address. */
export function getIdentityText(
  { method, address }: SignInIdentity,
  t: TFunction,
): string {
  if (address === null) return t("account.joining.signedInHidden")
  return t(`account.joining.signedIn.${method}`, { address })
}
