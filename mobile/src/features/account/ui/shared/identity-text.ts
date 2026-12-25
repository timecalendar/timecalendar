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

/** Who was, once the session has ended. */
export function getEndedIdentityText(
  { method, address }: SignInIdentity,
  t: TFunction,
): string {
  if (address === null) return t("account.trouble.wasSignedInHidden")
  return t(`account.trouble.wasSignedIn.${method}`, { address })
}
