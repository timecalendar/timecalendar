import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { ScrollView, StyleSheet } from "react-native"

import {
  headerScrollProps,
  PageHero,
  type PageHeroProps,
  RootPage,
} from "@/design"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"
import { Spacing } from "@/theme"

type Story = GalleryStory<PageHeroProps>

function Page({ children }: { children: ReactNode }) {
  return (
    <RootPage surface="grouped" scrollsUnderHeader>
      {({ laneStyle }) => (
        <ScrollView
          {...headerScrollProps(true)}
          contentContainerStyle={[laneStyle, styles.page]}
        >
          {children}
        </ScrollView>
      )}
    </RootPage>
  )
}

function TonesFixture() {
  const { t } = useTranslation()
  return (
    <Page>
      <PageHero
        icon={{ ios: "icloud.and.arrow.up", android: "cloud_upload" }}
        title={t("gallery.pageHero.brand")}
        caption={t("gallery.pageHero.brandCaption")}
        testID="page-hero-brand"
      />
      <PageHero
        icon={{ ios: "checkmark", android: "check" }}
        tone="positive"
        title={t("gallery.pageHero.positive")}
        testID="page-hero-positive"
      />
      <PageHero
        icon={{ ios: "wifi.slash", android: "wifi_off" }}
        tone="warning"
        title={t("gallery.pageHero.warning")}
        caption={t("gallery.pageHero.warningCaption")}
        testID="page-hero-warning"
      />
      <PageHero
        icon={{ ios: "trash", android: "delete" }}
        tone="destructive"
        title={t("gallery.pageHero.destructive")}
        testID="page-hero-destructive"
      />
    </Page>
  )
}

function LongStringsFixture() {
  const { t } = useTranslation()
  return (
    <Page>
      <PageHero
        icon={{ ios: "icloud.and.arrow.up", android: "cloud_upload" }}
        title={t("gallery.pageHero.long")}
        caption={t("gallery.pageHero.longCaption")}
        testID="page-hero-long"
      />
    </Page>
  )
}

const meta: GalleryMeta<PageHeroProps> = {
  id: "page-hero",
  title: "gallery.pageHero.title",
  component: PageHero,
  stories: ["Tones", "LongStrings"],
}

export default meta

export const Tones: Story = {
  name: "gallery.pageHero.story.tones",
  render: () => <TonesFixture />,
}

export const LongStrings: Story = {
  name: "gallery.pageHero.story.longStrings",
  render: () => <LongStringsFixture />,
}

const styles = StyleSheet.create({
  page: { gap: Spacing.five, paddingVertical: Spacing.four },
})
