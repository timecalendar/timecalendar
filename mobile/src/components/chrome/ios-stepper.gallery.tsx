import { useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { IosStepper, type IosStepperProps } from "@/components/chrome"
import { ListCell, ListSection, RootPage, ThemedText } from "@/design"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"

function Fixture() {
  const { t } = useTranslation()
  const [value, setValue] = useState(10)
  const count = t("gallery.androidNumberField.count", { count: value })
  return (
    <RootPage>
      <ListSection>
        <ListCell testID="gallery-ios-stepper-cell">
          <View style={styles.row}>
            <ThemedText>{count}</ThemedText>
            <IosStepper
              label={t("gallery.androidNumberField.times")}
              valueLabel={count}
              value={value}
              onChange={setValue}
              min={1}
              max={365}
              testID="gallery-ios-stepper"
            />
          </View>
        </ListCell>
      </ListSection>
    </RootPage>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
})

const meta: GalleryMeta<IosStepperProps> = {
  id: "ios-stepper",
  title: "gallery.iosStepper.title",
  component: IosStepper,
  stories: ["Default"],
}

export default meta

export const Default: GalleryStory<IosStepperProps> = {
  name: "gallery.iosStepper.story.default",
  render: () => <Fixture />,
  platforms: ["ios"],
}
