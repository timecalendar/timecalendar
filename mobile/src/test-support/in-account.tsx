import {
  createStandInClient,
  IDENTITIES,
  type StandInScene,
} from "@timecalendar/client-core/sync/testing"
import type { ReactElement } from "react"

import { AccountProvider } from "@/features/account/data"

/** The screen on a phone whose account is as the scene says. */
export const inAccount = (
  screen: ReactElement,
  scene: Partial<StandInScene>,
) => (
  <AccountProvider
    value={{
      client: createStandInClient(scene),
      identity: IDENTITIES.google,
      signIn: () => Promise.resolve("unavailable"),
    }}
  >
    {screen}
  </AccountProvider>
)
