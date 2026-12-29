import { useState } from "react"
import { useTranslation } from "react-i18next"

import { Button, Suggestion, type SuggestionProps } from "@/design"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"

const meta: GalleryMeta<SuggestionProps> = {
  id: "suggestion",
  title: "gallery.suggestion.title",
  component: Suggestion,
  stories: ["Setup"],
}
export default meta

function Fixture() {
  const { t } = useTranslation()
  const [visible, show] = useState(true)
  if (!visible)
    return (
      <Button
        variant="tonal"
        label={t("gallery.suggestion.title")}
        onPress={() => show(true)}
      />
    )
  return (
    <Suggestion
      icon={{ ios: "bell", android: "notifications" }}
      title={t("notifications.invitation.title")}
      action={t("notifications.invitation.action")}
      dismissLabel={t("notifications.invitation.dismiss")}
      onPress={() => show(false)}
      onDismiss={() => show(false)}
      testID="gallery-suggestion"
    />
  )
}

export const Setup: GalleryStory<SuggestionProps> = {
  name: "gallery.suggestion.story",
  render: () => <Fixture />,
}
