import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
  type HeaderMenu,
  SheetHeader,
  type SheetHeaderProps,
} from "@/components/chrome"
import { RootPage, ThemedText } from "@/design"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"

type Story = GalleryStory<SheetHeaderProps>

function Fixture({
  loading = false,
  withMenu = false,
  long = false,
}: {
  loading?: boolean
  withMenu?: boolean
  long?: boolean
}) {
  const { t } = useTranslation()
  const [last, setLast] = useState<string | null>(null)
  const menu: HeaderMenu = {
    accessibilityLabel: t("gallery.headerToolbar.more"),
    testID: "gallery-sheet-header-more",
    sections: [
      {
        id: "danger",
        actions: [
          {
            id: "delete",
            label: t("gallery.headerToolbar.delete"),
            destructive: true,
            onPress: () => setLast(t("gallery.headerToolbar.delete")),
          },
        ],
      },
    ],
  }
  return (
    <>
      <SheetHeader
        testID="gallery-sheet-header"
        cancel={{
          label: t("gallery.sheetHeader.cancel"),
          onPress: () => setLast(t("gallery.sheetHeader.cancel")),
        }}
        save={{
          label: t(long ? "gallery.stress.action" : "gallery.sheetHeader.save"),
          onPress: () => setLast(t("gallery.sheetHeader.save")),
        }}
        loading={loading}
        dismissDisabled={loading}
        {...(withMenu ? { menu } : {})}
      />
      <RootPage testID="gallery-sheet-header-page">
        <ThemedText>
          {t(
            loading
              ? "gallery.sheetHeader.caption.saving"
              : "gallery.sheetHeader.caption.editor",
          )}
        </ThemedText>
        <ThemedText testID="gallery-sheet-header-last">
          {last ?? t("gallery.headerAction.nonePressed")}
        </ThemedText>
      </RootPage>
    </>
  )
}

const meta: GalleryMeta<SheetHeaderProps> = {
  id: "sheet-header",
  title: "gallery.sheetHeader.title",
  component: SheetHeader,
  stories: ["Editor", "Saving", "WithMenu", "LongStrings"],
}

export default meta

export const Editor: Story = {
  name: "gallery.sheetHeader.story.editor",
  render: () => <Fixture />,
}

export const Saving: Story = {
  name: "gallery.sheetHeader.story.saving",
  render: () => <Fixture loading />,
}

export const WithMenu: Story = {
  name: "gallery.sheetHeader.story.withMenu",
  render: () => <Fixture withMenu />,
}

export const LongStrings: Story = {
  name: "gallery.sheetHeader.story.longStrings",
  render: () => <Fixture long />,
}
