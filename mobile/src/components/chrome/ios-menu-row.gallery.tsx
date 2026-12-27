import { useState } from "react"
import { useTranslation } from "react-i18next"

import { IosMenuRow, type IosMenuRowProps } from "@/components/chrome"
import { ListCell, ListSection, RootPage } from "@/design"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"

type Choice = "never" | "day" | "week"
type Story = GalleryStory<IosMenuRowProps<Choice>>

function Fixture({ isLong = false }: { isLong?: boolean }) {
  const { t } = useTranslation()
  const [value, setValue] = useState<Choice>("week")
  const labels: Record<Choice, string> = {
    never: t("personalEvents.repeat.never"),
    day: t("personalEvents.repeat.day"),
    week: isLong ? t("gallery.stress.title") : t("personalEvents.repeat.week"),
  }
  return (
    <RootPage>
      <ListSection>
        <ListCell testID="gallery-ios-menu-row-cell" padded={false}>
          <IosMenuRow<Choice>
            icon="repeat"
            label={t("personalEvents.repeat.label")}
            valueLabel={labels[value]}
            value={value}
            groups={[
              [{ value: "never", label: labels.never }],
              [
                { value: "day", label: labels.day },
                {
                  value: "week",
                  label: labels.week,
                  subtitle: t("gallery.menuView.choice.day"),
                },
              ],
            ]}
            onPick={setValue}
            testID="gallery-ios-menu-row"
          />
        </ListCell>
      </ListSection>
    </RootPage>
  )
}

const meta: GalleryMeta<IosMenuRowProps<Choice>> = {
  id: "ios-menu-row",
  title: "gallery.iosMenuRow.title",
  component: IosMenuRow,
  stories: ["Default", "LongStrings"],
}

export default meta

export const Default: Story = {
  name: "gallery.iosMenuRow.story.default",
  render: () => <Fixture />,
  platforms: ["ios"],
}

export const LongStrings: Story = {
  name: "gallery.iosMenuRow.story.long",
  render: () => <Fixture isLong />,
  platforms: ["ios"],
}
