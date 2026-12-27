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

const TONES: readonly PageHeroProps[] = [
  {
    icon: { ios: "icloud.and.arrow.up", android: "cloud_upload" },
    title: "Your calendar on all your devices",
    caption: "An account is optional.",
    testID: "page-hero-brand",
  },
  {
    icon: { ios: "checkmark", android: "check" },
    tone: "positive",
    title: "You're all set",
    testID: "page-hero-positive",
  },
  {
    icon: { ios: "trash", android: "delete" },
    tone: "destructive",
    title: "Delete your account?",
    testID: "page-hero-destructive",
  },
]

const LONG: readonly PageHeroProps[] = [
  {
    icon: { ios: "icloud.and.arrow.up", android: "cloud_upload" },
    title:
      "Emploi du temps de la licence professionnelle métiers de l'informatique",
    caption:
      "Vos calendriers, vos événements personnels et vos tâches se retrouvent sur chacun de vos appareils.",
    testID: "page-hero-long",
  },
]

function Heroes({ heroes }: { heroes: readonly PageHeroProps[] }) {
  return (
    <RootPage surface="grouped" scrollsUnderHeader>
      {({ laneStyle }) => (
        <ScrollView
          {...headerScrollProps(true)}
          contentContainerStyle={[laneStyle, styles.page]}
        >
          {heroes.map((hero) => (
            <PageHero key={hero.testID} {...hero} />
          ))}
        </ScrollView>
      )}
    </RootPage>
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
  render: () => <Heroes heroes={TONES} />,
}

export const LongStrings: Story = {
  name: "gallery.pageHero.story.longStrings",
  render: () => <Heroes heroes={LONG} />,
}

const styles = StyleSheet.create({
  page: { gap: Spacing.five, paddingVertical: Spacing.four },
})
