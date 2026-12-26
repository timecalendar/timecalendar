import { Stack, useRouter } from "expo-router"
import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Platform } from "react-native"

import { RootPage } from "@/design"
import { resolveLocale } from "@/features/calendar/data"
import { useSharedRepeat } from "@/features/personal-events/ui/form-sheet"
import { useDisplayZone } from "@/features/settings/prefs"

import { CustomRepeatAndroid } from "./custom-repeat-android"
import { CustomRepeatIos } from "./custom-repeat-ios"

const TEST_ID = "personal-event-custom-repeat"

/**
 * "Personnaliser": a rule that is none of the lines of "Répéter". On an iPhone each choice
 * counts at once, as in the settings of the system. On Android "Appliquer" takes them, and
 * Back leaves the form as it was.
 */
export function CustomRepeatScreen() {
  const { t, i18n } = useTranslation()
  const zone = useDisplayZone()
  const repeat = useSharedRepeat()
  // Not the shared `router`: a link that starts the app here leaves before it exists.
  const router = useRouter()
  // Only one time: a second one would close the form.
  const isLeaving = useRef(false)
  const leave = useCallback(() => {
    if (isLeaving.current) return
    isLeaving.current = true
    router.back()
  }, [router])

  // The event cannot repeat any more, or it became a new one: what is here was about
  // another event.
  const [openKey] = useState(repeat?.openKey)
  const isOver = repeat === null || repeat.openKey !== openKey
  useEffect(() => {
    if (isOver) leave()
  }, [isOver, leave])

  const reader = { t, locale: resolveLocale(i18n.language), zone }
  const ios = Platform.OS === "ios"
  const Page = ios ? CustomRepeatIos : CustomRepeatAndroid
  return (
    <>
      <Stack.Screen
        options={{
          title: t(
            ios
              ? "personalEvents.repeat.page.title"
              : "personalEvents.repeat.page.shortTitle",
          ),
        }}
      />
      <RootPage
        scrollsUnderHeader
        surface={ios ? "sheet" : "plain"}
        lane="readable"
        testID={TEST_ID}
      >
        {() =>
          isOver ? null : (
            <Page
              repeat={repeat}
              reader={reader}
              onLeave={leave}
              testID={TEST_ID}
            />
          )
        }
      </RootPage>
    </>
  )
}
