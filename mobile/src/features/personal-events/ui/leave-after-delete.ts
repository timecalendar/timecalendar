import { router } from "expo-router"

/**
 * After a delete the form closes. Opened from the event's details screen, it
 * also pops that screen: its event no longer exists, so a plain back would
 * strand the user on "event not found".
 */
export function leaveAfterDelete(openedFromEventDetails: boolean) {
  if (openedFromEventDetails && router.canDismiss()) {
    router.dismiss(2)
    return
  }
  router.back()
}
