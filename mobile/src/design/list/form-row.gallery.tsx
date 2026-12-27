import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
  DateTimeField,
  FormActionRow,
  FormChoiceRow,
  FormGroup,
  FormRow,
  type FormRowProps,
  KeyboardSafeActionLayout,
  RootPage,
  TextField,
} from "@/design"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"

type Story = GalleryStory<FormRowProps>

const DEVICE_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

const formatDate = (value: Date) =>
  value.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  })
const formatTime = (value: Date) =>
  value.toLocaleTimeString(undefined, { timeStyle: "short" })

function PageFixture() {
  const { t } = useTranslation()
  const [title, setTitle] = useState("")
  const [notes, setNotes] = useState("")
  const [isWeekly, setIsWeekly] = useState(false)
  const [starts, setStarts] = useState(() => new Date(2030, 0, 2, 9, 30))
  return (
    <RootPage>
      <KeyboardSafeActionLayout
        contentContainerStyle={{ paddingTop: 0, paddingHorizontal: 0 }}
      >
        <FormGroup first>
          <FormRow testID="gallery-form-row-title">
            <TextField
              variant="grouped"
              size="title"
              label=""
              accessibilityLabel={t("gallery.listCell.title")}
              placeholder={t("gallery.listCell.placeholder")}
              value={title}
              onChangeText={setTitle}
            />
          </FormRow>
        </FormGroup>
        <FormGroup testID="gallery-form-row-group">
          <FormRow icon="schedule" testID="gallery-form-row-starts">
            <DateTimeField
              variant="grouped"
              label={t("gallery.listCell.starts")}
              value={starts}
              zone={DEVICE_ZONE}
              formatValue={(value) =>
                `${formatDate(value)} ${formatTime(value)}`
              }
              formatDate={formatDate}
              formatTime={formatTime}
              onChange={setStarts}
              testID="gallery-form-row-starts-field"
            />
          </FormRow>
          <FormChoiceRow
            icon="repeat"
            label={t("personalEvents.repeat.label")}
            value={
              isWeekly
                ? t("personalEvents.repeat.week")
                : t("personalEvents.repeat.never")
            }
            onPress={() => setIsWeekly((was) => !was)}
            testID="gallery-form-row-choice"
          />
        </FormGroup>
        <FormGroup>
          <FormRow icon="notes" multiline testID="gallery-form-row-notes">
            <TextField
              variant="grouped"
              multiline
              label=""
              accessibilityLabel={t("gallery.listCell.notes")}
              placeholder={t("gallery.listCell.notes")}
              value={notes}
              onChangeText={setNotes}
            />
          </FormRow>
        </FormGroup>
        <FormGroup>
          <FormActionRow
            icon="delete"
            label={t("personalEvents.form.delete")}
            destructive
            onPress={() => setTitle("")}
            testID="gallery-form-row-delete"
          />
        </FormGroup>
      </KeyboardSafeActionLayout>
    </RootPage>
  )
}

const meta: GalleryMeta<FormRowProps> = {
  id: "form-row",
  title: "gallery.formRow.title",
  component: FormRow,
  stories: ["Page"],
}

export default meta

export const Page: Story = {
  name: "gallery.formRow.story.page",
  render: () => <PageFixture />,
}
