import { router } from "expo-router"
import { useEffect, useEffectEvent, useRef } from "react"
import { useTranslation } from "react-i18next"
import { Alert, BackHandler } from "react-native"

type FeedbackDiscardGuardOptions = {
  /** The draft holds text a dismissal would lose. */
  dirty: boolean
  /** A send is in flight: no way out until it settles. */
  busy: boolean
}

/**
 * The feedback sheet's way out, as Mail's compose sheet: Cancel and Android
 * Back close a clean draft at once and ask first ("Discard message?") on a
 * dirty one. The iOS swipe-to-dismiss is locked by SheetHeader
 * `dismissDisabled` while dirty, so the sheet only leaves through Cancel. A
 * successful send calls `allowLeave()` before dismissing.
 */
export function useFeedbackDiscardGuard({
  dirty,
  busy,
}: FeedbackDiscardGuardOptions) {
  const { t } = useTranslation()
  const leaving = useRef(false)
  const prompting = useRef(false)

  function leave() {
    leaving.current = true
    router.back()
  }

  function requestClose() {
    if (leaving.current || busy) return
    if (!dirty) {
      leave()
      return
    }
    if (prompting.current) return
    prompting.current = true
    const release = () => {
      prompting.current = false
    }
    Alert.alert(
      t("feedback.discard.title"),
      t("feedback.discard.message"),
      [
        {
          text: t("feedback.discard.keepEditing"),
          style: "cancel",
          onPress: release,
        },
        {
          text: t("feedback.discard.confirm"),
          style: "destructive",
          onPress: () => {
            release()
            leave()
          },
        },
      ],
      { cancelable: true, onDismiss: release },
    )
  }

  // Reads the latest dirty/busy, so Back is subscribed once, not per keystroke.
  const onHardwareBack = useEffectEvent(() => {
    if (leaving.current) return false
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
