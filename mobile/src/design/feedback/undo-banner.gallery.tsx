import { useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import {
  Button,
  RootPage,
  ThemedText,
  UndoBanner,
  type UndoBannerProps,
} from "@/design"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"
import { Spacing } from "@/theme"

type Story = GalleryStory<UndoBannerProps>

function Fixture({
  placement = "floating",
  tone = "default",
  long = false,
}: {
  placement?: UndoBannerProps["placement"]
  tone?: UndoBannerProps["tone"]
  long?: boolean
}) {
  const { t } = useTranslation()
  const [visible, setVisible] = useState(true)
  const [undone, setUndone] = useState(0)
  return (
    <RootPage>
      <View style={styles.page}>
        <ThemedText tone="secondary" testID="gallery-undo-banner-count">
          {t("gallery.undoBanner.undone", { count: undone })}
        </ThemedText>
        {visible ? null : (
          <Button
            variant="tonal"
            label={t("gallery.undoBanner.show")}
            onPress={() => setVisible(true)}
            testID="gallery-undo-banner-show"
          />
        )}
        {visible ? (
          <UndoBanner
            message={t(
              long
                ? "gallery.stress.body"
                : tone === "danger"
                  ? "gallery.undoBanner.failed"
                  : "gallery.undoBanner.message",
            )}
            action={{
              label: t(
                long ? "gallery.stress.action" : "gallery.undoBanner.undo",
              ),
              onPress: () => {
                setUndone((count) => count + 1)
                setVisible(false)
              },
            }}
            tone={tone}
            placement={placement}
            testID="gallery-undo-banner"
          />
        ) : null}
      </View>
    </RootPage>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, gap: Spacing.three },
})

const meta: GalleryMeta<UndoBannerProps> = {
  id: "undo-banner",
  title: "gallery.undoBanner.title",
  component: UndoBanner,
  stories: ["Floating", "Inline", "Danger", "LongStrings"],
}

export default meta

export const Floating: Story = {
  name: "gallery.undoBanner.story.floating",
  render: () => <Fixture />,
}

export const Inline: Story = {
  name: "gallery.undoBanner.story.inline",
  render: () => <Fixture placement="inline" />,
}

export const Danger: Story = {
  name: "gallery.undoBanner.story.danger",
  render: () => <Fixture tone="danger" placement="inline" />,
}

export const LongStrings: Story = {
  name: "gallery.undoBanner.story.longStrings",
  render: () => <Fixture long />,
}
