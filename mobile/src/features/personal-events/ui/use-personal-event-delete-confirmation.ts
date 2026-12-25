import { router } from "expo-router"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Alert, Platform } from "react-native"

import { haptics } from "@/design"
import type { EventDate } from "@/features/calendar/data"
import { useDeleteEvent } from "@/features/personal-events/form"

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

export function usePersonalEventDeleteConfirmation(
  date?: EventDate,
  {
    openedFromEventDetails = false,
    beforeLeave,
  }: {
    openedFromEventDetails?: boolean
    /** Runs just before the screen leaves after a delete (the discard guard). */
    beforeLeave?: () => void
  } = {},
) {
  const { t } = useTranslation()
  const deletion = useDeleteEvent()
  const [isDeleting, setIsDeleting] = useState(false)
  const phase = useRef<"idle" | "prompting" | "deleting">("idle")
  const promptGeneration = useRef(0)

  function requestDelete() {
    if (date === undefined || phase.current !== "idle") {
      return
    }
    phase.current = "prompting"
    const generation = ++promptGeneration.current

    const releasePrompt = () => {
      if (
        promptGeneration.current === generation &&
        phase.current !== "deleting"
      ) {
        promptGeneration.current += 1
        phase.current = "idle"
      }
    }

    Alert.alert(
      t("personalEvents.form.deleteConfirmation.title"),
      t("personalEvents.form.deleteConfirmation.message"),
      [
        {
          text: t("personalEvents.form.deleteConfirmation.cancel"),
          style: "cancel",
          onPress: releasePrompt,
        },
        {
          text: t("personalEvents.form.deleteConfirmation.confirm"),
          style: "destructive",
          onPress: async () => {
            if (
              promptGeneration.current !== generation ||
              phase.current === "deleting"
            ) {
              return
            }
            promptGeneration.current += 1
            phase.current = "deleting"
            haptics.warning()
            setIsDeleting(true)

            const removed = await deletion.remove(date)
            if (removed) {
              haptics.success()
              beforeLeave?.()
              leaveAfterDelete(openedFromEventDetails)
              return
            }
            haptics.error()
            phase.current = "idle"
            setIsDeleting(false)
          },
        },
      ],
      Platform.OS === "android"
        ? { cancelable: true, onDismiss: releasePrompt }
        : undefined,
    )

    if (Platform.OS === "ios") {
      queueMicrotask(() => {
        if (
          promptGeneration.current === generation &&
          phase.current === "prompting"
        ) {
          phase.current = "idle"
        }
      })
    }
  }

  return {
    deleteFailed: deletion.failed,
    isDeleting,
    requestDelete,
  }
}
