import { useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import {
  AndroidRoundDays,
  type AndroidRoundDaysProps,
} from "@/components/chrome"
import { RootPage, ThemedText } from "@/design"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"
import { Spacing } from "@/theme"

type Story = GalleryStory<AndroidRoundDaysProps>

const WEEK = [1, 2, 3, 4, 5, 6, 7]

// 7 January 2030 is a Monday.
function weekdayIn(language: string, day: number, weekday: "long" | "narrow") {
  return new Date(Date.UTC(2030, 0, 6 + day)).toLocaleDateString(language, {
    weekday,
    timeZone: "UTC",
  })
}

function Fixture({ initial }: { initial: number[] }) {
  const { t, i18n } = useTranslation()
  const [picked, setPicked] = useState(initial)
  return (
    <RootPage>
      <View style={styles.field}>
        <ThemedText type="label" tone="secondary">
          {t("gallery.androidRoundDays.label")}
        </ThemedText>
        <AndroidRoundDays
          days={WEEK.map((day) => ({
            day,
            letter: weekdayIn(i18n.language, day, "narrow"),
            name: weekdayIn(i18n.language, day, "long"),
          }))}
          picked={picked}
          onChange={setPicked}
          testID="gallery-android-round-days"
        />
      </View>
    </RootPage>
  )
}

const styles = StyleSheet.create({ field: { gap: Spacing.two } })

const meta: GalleryMeta<AndroidRoundDaysProps> = {
  id: "android-round-days",
  title: "gallery.androidRoundDays.title",
  component: AndroidRoundDays,
  stories: ["Default", "LastDay"],
}

export default meta

export const Default: Story = {
  name: "gallery.androidRoundDays.story.default",
  render: () => <Fixture initial={[1, 4]} />,
  platforms: ["android"],
}

export const LastDay: Story = {
  name: "gallery.androidRoundDays.story.lastDay",
  render: () => <Fixture initial={[4]} />,
  platforms: ["android"],
}
