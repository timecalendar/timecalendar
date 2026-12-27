import { useFocusEffect } from "expo-router"
import { useEffect, useEffectEvent, useRef } from "react"
import { useTranslation } from "react-i18next"
import { Alert, BackHandler } from "react-native"

type DiscardChangesGuardOptions = {
  /** The form holds edits a dismissal would lose. */
  dirty: boolean
  /** A save or delete is in flight: no way out until it settles. */
  busy: boolean
  close: () => void
}

/**
 * The modal editor's way out. Cancel and Android Back close a clean form at
 * once; on a dirty one they ask first ("Discard changes?" — Keep Editing /
 * Discard Changes), as Apple Calendar and the M3 full-screen dialog do. The iOS
 * swipe-to-dismiss is locked by the caller (SheetHeader `dismissDisabled`)
 * while dirty, so the sheet can only leave through Cancel.
 *
 * A successful save or delete calls `allowLeave()` before navigating, so the
 * screen's own exit is never questioned.
 */
export function useDiscardChangesGuard({
  dirty,
  busy,
  close,
}: DiscardChangesGuardOptions) {
  const { t } = useTranslation()
  const leaving = useRef(false)
  const prompting = useRef(false)
  // Back on a page over the form is for that page.
  const isInFront = useRef(true)
  useFocusEffect(() => {
    isInFront.current = true
    return () => {
      isInFront.current = false
    }
  })

  function requestClose() {
    if (leaving.current || busy) return
    if (!dirty) {
      leaving.current = true
      close()
      return
    }
    if (prompting.current) return
    prompting.current = true
    const release = () => {
      prompting.current = false
    }
    Alert.alert(
      t("personalEvents.form.discard.title"),
      t("personalEvents.form.discard.message"),
      [
        {
          text: t("personalEvents.form.discard.keepEditing"),
          style: "cancel",
          onPress: release,
        },
        {
          text: t("personalEvents.form.discard.confirm"),
          style: "destructive",
          onPress: () => {
            release()
            leaving.current = true
            close()
          },
        },
      ],
      { cancelable: true, onDismiss: release },
    )
  }

  // An effect event reads the latest dirty/busy, so the Android Back
  // subscription is registered once rather than on every keystroke.
  const onHardwareBack = useEffectEvent(() => {
    if (leaving.current || !isInFront.current) return false
    requestClose()
    return true
  })

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () =>
      onHardwareBack(),
    )
    return () => subscription.remove()
  }, [])

  return {
    requestClose,
    allowLeave: () => {
      leaving.current = true
    },
  }
}
