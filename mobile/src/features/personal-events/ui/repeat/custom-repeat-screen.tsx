import type { RepeatChoice } from "@timecalendar/client-core/events"
import { Stack, useFocusEffect } from "expo-router"
import { useEffect, useEffectEvent, useState } from "react"
import { useTranslation } from "react-i18next"
import { BackHandler, Platform } from "react-native"

import { RootPage } from "@/design"
import { resolveLocale } from "@/features/calendar/data"
import {
  type FormSheet,
  useFormSheet,
} from "@/features/personal-events/ui/form-sheet"
import { useClosePage } from "@/features/personal-events/ui/use-close-route"
import { useDisplayZone } from "@/features/settings/prefs"

import { CustomRepeatAndroid } from "./custom-repeat-android"
import { CustomRepeatIos } from "./custom-repeat-ios"

const TEST_ID = "personal-event-custom-repeat"

/**
 * Whether the page has nothing left to change: the form saves, its event cannot repeat any
 * more, or it became a new one, and what is here was about another event. An iPhone shows
 * what is picked already, so without a repetition it has nothing to show either.
 */
const isOverFor = (openKey: string | undefined, sheet: FormSheet) =>
  sheet.isSaving ||
  sheet.repeat === null ||
  sheet.repeat.openKey !== openKey ||
  (Platform.OS === "ios" && sheet.repeat.form.choice === null)

/**
 * "Personnaliser": a rule that is none of the lines of "Répéter". On an iPhone each choice
 * counts at once, as in the settings of the system. On Android "Appliquer" takes them, and
 * Back leaves the form as it was.
 */
export function CustomRepeatScreen() {
  const { t, i18n } = useTranslation()
  const zone = useDisplayZone()
  const { sheet, read } = useFormSheet()
  const { repeat } = sheet
  const [openKey] = useState(repeat?.openKey)
  const isOver = isOverFor(openKey, sheet)

  // The one way out. A second press, or one that comes with another, finds the page closing.
  const close = useClosePage()
  // The form says what is picked in an effect, which can come after the first render here.
  const closeWhenOver = useEffectEvent(() => {
    if (isOverFor(openKey, read())) close()
  })
  useEffect(() => closeWhenOver(), [isOver])
  useFocusEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        close()
        return true
      },
    )
    return () => subscription.remove()
  })
  const apply = (choice: RepeatChoice) => {
    // The button outlives what it was about, until the bar is drawn again.
    const now = read()
    if (now.repeat === null || isOverFor(openKey, now) || !close()) return
    now.repeat.onPick({ ...now.repeat.picked, choice })
  }

  const reader = { t, locale: resolveLocale(i18n.language), zone }
  const ios = Platform.OS === "ios"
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
        {() => {
          if (isOver || repeat === null) return null
          return ios ? (
            <CustomRepeatIos repeat={repeat} reader={reader} testID={TEST_ID} />
          ) : (
            <CustomRepeatAndroid
              repeat={repeat}
              reader={reader}
              onApply={apply}
              testID={TEST_ID}
            />
          )
        }}
      </RootPage>
    </>
  )
}
