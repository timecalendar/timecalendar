import { REPEAT_LIMITS } from "@timecalendar/client-core/events"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import {
  AndroidNumberField,
  type AndroidNumberFieldProps,
} from "@/components/chrome"
import { RootPage, ThemedText } from "@/design"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"
import { Spacing } from "@/theme"

type Story = GalleryStory<AndroidNumberFieldProps>

type Example = "every" | "times"

function Field({ example, initial }: { example: Example; initial: number }) {
  const { t } = useTranslation()
  const [value, setValue] = useState(initial)
  const label = t(
    example === "every"
      ? "gallery.androidNumberField.every"
      : "gallery.androidNumberField.times",
  )
  return (
    <View style={styles.field}>
      <ThemedText type="label" tone="secondary">
        {label}
      </ThemedText>
      <AndroidNumberField
        label={label}
        value={value}
        onChange={setValue}
        min={1}
        max={REPEAT_LIMITS[example]}
        format={
          example === "times"
            ? (count) => t("gallery.androidNumberField.count", { count })
            : undefined
        }
        decreaseLabel={t("gallery.androidNumberField.decrease")}
        increaseLabel={t("gallery.androidNumberField.increase")}
        testID={`gallery-android-number-field-${example}`}
      />
    </View>
  )
}

function Fixture({ every, times }: { every: number; times: number }) {
  return (
    <RootPage>
      <View style={styles.page}>
        <Field example="every" initial={every} />
        <Field example="times" initial={times} />
      </View>
    </RootPage>
  )
}

const styles = StyleSheet.create({
  page: { gap: Spacing.four },
  field: { gap: Spacing.two },
})

const meta: GalleryMeta<AndroidNumberFieldProps> = {
  id: "android-number-field",
  title: "gallery.androidNumberField.title",
  component: AndroidNumberField,
  stories: ["Default", "Limits"],
}

export default meta

export const Default: Story = {
  name: "gallery.androidNumberField.story.default",
  render: () => <Fixture every={2} times={10} />,
  platforms: ["android"],
}

export const Limits: Story = {
  name: "gallery.androidNumberField.story.limits",
  render: () => <Fixture every={1} times={REPEAT_LIMITS.times} />,
  platforms: ["android"],
}
