import { useEffect, useRef, useState } from "react"

import { haptics } from "@/design"
import {
  promptNotificationPermission,
  useNotificationPermissionStatus,
} from "@/features/notifications/data"

// An OS grant belongs to the device. Only commit the particular switch the
// student tapped, and never replay a refused choice on return from Settings.
export function useNotificationChoice() {
  const permission = useNotificationPermissionStatus()
  const pending = useRef(false)
  const [revision, reset] = useState(0)
  useEffect(
    () => () => {
      pending.current = false
    },
    [],
  )

  const choose =
    (save: (value: boolean) => void) => async (enabled: boolean) => {
      if (pending.current) return
      haptics.selection()
      if (!enabled || permission === "authorized") {
        save(enabled)
        return
      }
      if (permission === "not_determined") {
        pending.current = true
        const result = await promptNotificationPermission().catch(
          () => "unknown",
        )
        if (!pending.current) return
        pending.current = false
        if (result === "authorized") {
          save(true)
          return
        }
      }
      // Restore native switches that updated optimistically.
      reset((value) => value + 1)
    }

  return { permission, revision, choose }
}
