import { useState } from "react"
import { useTranslation } from "react-i18next"
import { ScrollView, StyleSheet } from "react-native"

import {
  headerScrollProps,
  ListRow,
  ListSection,
  RootPage,
  SwipeableRow,
  type SwipeableRowProps,
  type SwipeAction,
  ThemedText,
} from "@/design"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"
import { Spacing } from "@/theme"

type Story = GalleryStory<SwipeableRowProps>

function Fixture({ long = false }: { long?: boolean }) {
  const { t } = useTranslation()
  const [last, setLast] = useState<string | null>(null)
  const actions = (row: string): SwipeAction[] => [
    {
      id: "pin",
      label: t("gallery.swipeableRow.pin"),
      icon: { ios: "pin", android: "today" },
      tone: "brand",
      onPress: () => setLast(t("gallery.swipeableRow.pinned", { row })),
    },
    {
      id: "hide",
      label: t(long ? "gallery.stress.word" : "gallery.swipeableRow.hide"),
      icon: { ios: "eye.slash", android: "event_busy" },
      tone: "destructive",
      onPress: () => setLast(t("gallery.swipeableRow.hidden", { row })),
    },
  ]
  const rows = long
    ? [t("gallery.stress.title")]
    : [t("gallery.swipeableRow.first"), t("gallery.swipeableRow.second")]
  return (
    <RootPage surface="grouped" scrollsUnderHeader>
      {({ laneStyle }) => (
        <ScrollView
          {...headerScrollProps(true)}
          contentContainerStyle={[laneStyle, styles.scroll]}
        >
          <ListSection
            title={t("gallery.swipeableRow.section")}
            footer={t("gallery.swipeableRow.footer")}
          >
            {rows.map((row, index) => (
              <SwipeableRow
                key={row}
                trailingActions={actions(row)}
                testID={`gallery-swipeable-row-${index}`}
              >
                <ListRow
                  label={row}
                  onPress={() =>
                    setLast(t("gallery.swipeableRow.opened", { row }))
                  }
                  testID={`gallery-swipeable-row-${index}-row`}
                />
              </SwipeableRow>
            ))}
          </ListSection>
          <ThemedText tone="secondary" testID="gallery-swipeable-row-last">
            {last ?? t("gallery.swipeableRow.none")}
          </ThemedText>
        </ScrollView>
      )}
    </RootPage>
  )
}

const styles = StyleSheet.create({
  scroll: { paddingTop: Spacing.four },
})

const meta: GalleryMeta<SwipeableRowProps> = {
  id: "swipeable-row",
  title: "gallery.swipeableRow.title",
  component: SwipeableRow,
  stories: ["Trailing", "LongStrings"],
}

export default meta

export const Trailing: Story = {
  name: "gallery.swipeableRow.story.trailing",
  render: () => <Fixture />,
}

export const LongStrings: Story = {
  name: "gallery.swipeableRow.story.longStrings",
  render: () => <Fixture long />,
}
