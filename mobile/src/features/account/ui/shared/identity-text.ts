import type { SignInIdentity } from "@timecalendar/client-core/sync"
import type { TFunction } from "i18next"

/** The address, or that Apple hides it. */
export const getAddressText = (
  { address }: SignInIdentity,
  t: TFunction,
): string => address ?? t("account.identity.hidden")

/** How the student signed in, or did before the session ended. */
export const getMethodText = (
  { method }: SignInIdentity,
  t: TFunction,
  hasEnded = false,
): string => t(`account.identity.${hasEnded ? "ended" : "signedIn"}.${method}`)
