import { isLegacyMigrationPending } from "@/features/legacy-migration"
import {
  mayOfferFirstLaunchOnboarding,
  readFirstLaunchFlags,
} from "@/features/onboarding/store"

import { useAccount } from "./account-context"
import { useIsAccountOffered } from "./use-is-account-offered"

/** True on a new installation, until its first journey ends. */
export const isFirstLaunch = (): boolean =>
  mayOfferFirstLaunchOnboarding({
    ...readFirstLaunchFlags(),
    migrationPending: isLegacyMigrationPending(),
  })

/** Whether the first launch shows "I already have a TimeCalendar account". */
export function useOffersFirstLaunchSignIn(): boolean {
  const isOffered = useIsAccountOffered()
  const { status } = useAccount().state
  return isOffered === true && status === "signedOut" && isFirstLaunch()
}
