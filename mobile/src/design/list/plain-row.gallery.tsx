import { useTranslation } from "react-i18next"

import {
  Icon,
  type MaterialGlyph,
  PlainRow,
  type PlainRowProps,
  RootPage,
  ThemedText,
} from "@/design"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"
import { ListGeometry, useTheme } from "@/theme"

type Story = GalleryStory<PlainRowProps>

function RowIcon({ glyph }: { glyph: MaterialGlyph }) {
  const theme = useTheme()
  return (
    <Icon
      ios="info.circle"
      android={glyph}
      size={ListGeometry.android.leadingIcon}
      color={theme.textSecondary}
      scaling="fixed"
    />
  )
}

function PageFixture() {
  const { t } = useTranslation()
  return (
    <RootPage>
      <PlainRow
        leading={<RowIcon glyph="location_on" />}
        testID="gallery-plain-row-place"
      >
        <ThemedText>{t("gallery.plainRow.place")}</ThemedText>
      </PlainRow>
      <PlainRow
        compact
        leading={<RowIcon glyph="group" />}
        testID="gallery-plain-row-people"
      >
        <ThemedText>{t("gallery.plainRow.people")}</ThemedText>
      </PlainRow>
      <PlainRow compact leading={<RowIcon glyph="notes" />}>
        <ThemedText>{t("gallery.plainRow.note")}</ThemedText>
      </PlainRow>
    </RootPage>
  )
}

const meta: GalleryMeta<PlainRowProps> = {
  id: "plain-row",
  title: "gallery.plainRow.title",
  component: PlainRow,
  stories: ["Page"],
}

export default meta

export const Page: Story = {
  name: "gallery.plainRow.story.page",
  render: () => <PageFixture />,
}
