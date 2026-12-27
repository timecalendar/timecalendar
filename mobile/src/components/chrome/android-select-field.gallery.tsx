import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
  AndroidSelectField,
  type AndroidSelectFieldProps,
} from "@/components/chrome"
import { RootPage } from "@/design"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"

type Unit = "week" | "month"
type Story = GalleryStory<AndroidSelectFieldProps<Unit>>

const UNITS = ["week", "month"] as const

function Fixture() {
  const { t } = useTranslation()
  const [value, setValue] = useState<Unit>("week")
  return (
    <RootPage>
      <AndroidSelectField<Unit>
        label={t("gallery.androidSelectField.label")}
        value={value}
        options={UNITS.map((unit) => ({
          value: unit,
          label: t(`gallery.androidSelectField.${unit}`),
        }))}
        onSelect={setValue}
        testID="gallery-android-select-field"
      />
    </RootPage>
  )
}

const meta: GalleryMeta<AndroidSelectFieldProps<Unit>> = {
  id: "android-select-field",
  title: "gallery.androidSelectField.title",
  component: AndroidSelectField,
  stories: ["Default"],
}

export default meta

export const Default: Story = {
  name: "gallery.androidSelectField.story.default",
  render: () => <Fixture />,
  platforms: ["android"],
}
