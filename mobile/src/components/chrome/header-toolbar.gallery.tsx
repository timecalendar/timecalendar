import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
  type HeaderMenu,
  HeaderToolbar,
  type HeaderToolbarProps,
} from "@/components/chrome"
import { RootPage, ThemedText } from "@/design"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"

type Story = GalleryStory<HeaderToolbarProps>

function Fixture({
  withAction = false,
  long = false,
}: {
  withAction?: boolean
  long?: boolean
}) {
  const { t } = useTranslation()
  const [last, setLast] = useState<string | null>(null)
  const press = (name: string) => () => setLast(name)
  const menu: HeaderMenu = {
    accessibilityLabel: t("gallery.headerToolbar.more"),
    testID: "gallery-header-toolbar-more",
    sections: [
      {
        id: "main",
        actions: [
          {
            id: "hide",
            label: t(
              long ? "gallery.stress.action" : "gallery.headerToolbar.hide",
            ),
            icon: { ios: "eye.slash", android: "visibility_off" },
            onPress: press(t("gallery.headerToolbar.hide")),
          },
          {
            id: "share",
            label: t("gallery.headerToolbar.share"),
            onPress: press(t("gallery.headerToolbar.share")),
          },
        ],
      },
      {
        id: "danger",
        actions: [
          {
            id: "delete",
            label: t("gallery.headerToolbar.delete"),
            destructive: true,
            onPress: press(t("gallery.headerToolbar.delete")),
          },
        ],
      },
    ],
  }
  return (
    <>
      <HeaderToolbar
        menu={menu}
        actions={
          withAction
            ? [
                {
                  icon: { ios: "calendar", android: "today" },
                  accessibilityLabel: t("gallery.headerAction.today"),
                  onPress: press(t("gallery.headerAction.today")),
                  testID: "gallery-header-toolbar-today",
                },
              ]
            : []
        }
      />
      <RootPage testID="gallery-header-toolbar-page">
        <ThemedText>{t("gallery.headerToolbar.caption")}</ThemedText>
        <ThemedText testID="gallery-header-toolbar-last">
          {last ?? t("gallery.headerAction.nonePressed")}
        </ThemedText>
      </RootPage>
    </>
  )
}

const meta: GalleryMeta<HeaderToolbarProps> = {
  id: "header-toolbar",
  title: "gallery.headerToolbar.title",
  component: HeaderToolbar,
  stories: ["Menu", "ActionAndMenu", "LongStrings"],
}

export default meta

export const Menu: Story = {
  name: "gallery.headerToolbar.story.menu",
  render: () => <Fixture />,
}

export const ActionAndMenu: Story = {
  name: "gallery.headerToolbar.story.actionAndMenu",
  render: () => <Fixture withAction />,
}

export const LongStrings: Story = {
  name: "gallery.headerToolbar.story.longStrings",
  render: () => <Fixture long />,
}
