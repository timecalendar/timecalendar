import type { ComponentType } from "react"

import { useIsAccountOffered } from "@/features/account/data"
import { useLeaveToHome } from "@/hooks/use-leave-to-home"

/**
 * Wraps every screen of `src/app/account/`. A deep link reaches a route in every
 * app: where the account is not offered, the route leaves for Home at once.
 */
export function accountRoute(Screen: ComponentType) {
  return function AccountRoute() {
    const isOffered = useIsAccountOffered()
    if (isOffered === null) return null
    return isOffered ? <Screen /> : <Leave />
  }
}

function Leave() {
  useLeaveToHome()
  return null
}
