import { useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet } from "react-native"

import {
  DateTimeField,
  KeyboardSafeActionLayout,
  ListCell,
  type ListCellProps,
  ListSection,
  RootPage,
  TextField,
} from "@/design"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"
import { Spacing } from "@/theme"

type Story = GalleryStory<ListCellProps>

const DEVICE_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

const formatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: DEVICE_ZONE,
})

function FormFixture({ long = false }: { long?: boolean }) {
  const { t } = useTranslation()
  const [title, setTitle] = useState("")
  const [notes, setNotes] = useState("")
  const [starts, setStarts] = useState(() => new Date(2030, 0, 2, 9, 30))
  return (
    <RootPage surface="grouped">
      <KeyboardSafeActionLayout testID="gallery-list-cell-form">
        <ListSection
          title={t(long ? "gallery.stress.title" : "gallery.listCell.section")}
          footer={t(long ? "gallery.stress.body" : "gallery.listCell.footer")}
          testID="gallery-list-cell-section"
        >
          <ListCell testID="gallery-list-cell-title">
            <TextField
              variant="grouped"
              label={t(
                long ? "gallery.stress.title" : "gallery.listCell.title",
              )}
              placeholder={t("gallery.listCell.placeholder")}
              value={title}
              onChangeText={setTitle}
              testID="gallery-list-cell-title-field"
            />
          </ListCell>
          <ListCell testID="gallery-list-cell-starts">
            <DateTimeField
              variant="grouped"
              label={t(
                long ? "gallery.stress.word" : "gallery.listCell.starts",
              )}
              value={starts}
              zone={DEVICE_ZONE}
              formatValue={(value) => formatter.format(value)}
              onChange={setStarts}
              testID="gallery-list-cell-starts-field"
            />
          </ListCell>
          <ListCell testID="gallery-list-cell-notes">
            <TextField
              variant="grouped"
              multiline
              label={t("gallery.listCell.notes")}
              value={notes}
              onChangeText={setNotes}
              testID="gallery-list-cell-notes-field"
              style={styles.notes}
            />
          </ListCell>
        </ListSection>
      </KeyboardSafeActionLayout>
    </RootPage>
  )
}

const styles = StyleSheet.create({
  notes: { paddingBottom: Spacing.one },
})

const meta: GalleryMeta<ListCellProps> = {
  id: "list-cell",
  title: "gallery.listCell.storyTitle",
  component: ListCell,
  stories: ["GroupedForm", "LongStrings"],
}

export default meta

export const GroupedForm: Story = {
  name: "gallery.listCell.story.groupedForm",
  render: () => <FormFixture />,
}

export const LongStrings: Story = {
  name: "gallery.listCell.story.longStrings",
  render: () => <FormFixture long />,
}
