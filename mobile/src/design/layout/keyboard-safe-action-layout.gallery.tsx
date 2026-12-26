import { type ComponentProps, type ComponentRef, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import {
  Button,
  KeyboardSafeActionLayout,
  ListCell,
  ListRow,
  ListSection,
  PageIntro,
  RootPage,
  TextField,
  ThemedText,
  useReveal,
} from "@/design"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"
import { Spacing } from "@/theme"

type Story = GalleryStory<ComponentProps<typeof KeyboardSafeActionLayout>>

const LONG_FIELDS = 4

const LINES = 9

// About the height of a calendar of the system.
const PART_HEIGHT = 320

function Field({ label, testID }: { label: string; testID: string }) {
  const [value, setValue] = useState("")
  return (
    <TextField
      testID={testID}
      label={label}
      value={value}
      onChangeText={setValue}
    />
  )
}

function Submit({ label }: { label: string }) {
  return (
    <Button
      variant="filled"
      testID="gallery-keyboard-layout-submit"
      label={label}
      onPress={() => {}}
    />
  )
}

function FormFixture({ fillsViewport = false }: { fillsViewport?: boolean }) {
  const { t } = useTranslation()
  return (
    <RootPage scrollsUnderHeader={!fillsViewport}>
      {() => (
        <KeyboardSafeActionLayout
          contentPlacement={fillsViewport ? "center" : "top"}
          testID="gallery-keyboard-layout"
          actions={
            <Submit label={t("gallery.keyboardSafeActionLayout.submit")} />
          }
        >
          <PageIntro caption={t("gallery.keyboardSafeActionLayout.caption")} />
          <Field
            label={t("gallery.keyboardSafeActionLayout.fieldLabel")}
            testID="gallery-keyboard-layout-input"
          />
        </KeyboardSafeActionLayout>
      )}
    </RootPage>
  )
}

function LongStringsFixture() {
  const { t } = useTranslation()
  return (
    <RootPage scrollsUnderHeader>
      {() => (
        <KeyboardSafeActionLayout
          testID="gallery-keyboard-layout"
          actions={<Submit label={t("gallery.stress.action")} />}
        >
          <PageIntro caption={t("gallery.stress.body")} />
          {Array.from({ length: LONG_FIELDS }, (_, index) => (
            <Field
              key={index}
              label={t("gallery.keyboardSafeActionLayout.longFieldLabel", {
                number: index + 1,
              })}
              testID={`gallery-keyboard-layout-input-${index + 1}`}
            />
          ))}
          <ThemedText>{t("gallery.stress.body")}</ThemedText>
        </KeyboardSafeActionLayout>
      )}
    </RootPage>
  )
}

function OpenedPart() {
  const { t } = useTranslation()
  const reveal = useReveal()
  const room = useRef<ComponentRef<typeof View>>(null)
  return (
    <ListCell testID="gallery-keyboard-layout-part-cell">
      <View
        ref={room}
        testID="gallery-keyboard-layout-part"
        style={styles.part}
        onLayout={() => reveal(room.current)}
      >
        <ThemedText>{t("gallery.keyboardSafeActionLayout.part")}</ThemedText>
      </View>
    </ListCell>
  )
}

function OpensInPlaceFixture() {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  return (
    <RootPage scrollsUnderHeader>
      {() => (
        <KeyboardSafeActionLayout testID="gallery-keyboard-layout">
          <ListSection>
            {Array.from({ length: LINES }, (_, index) => (
              <ListRow
                key={index}
                testID={`gallery-keyboard-layout-line-${index + 1}`}
                label={t("gallery.keyboardSafeActionLayout.line", {
                  number: index + 1,
                })}
              />
            ))}
          </ListSection>
          <ListSection>
            <ListRow
              testID="gallery-keyboard-layout-open"
              label={t("gallery.keyboardSafeActionLayout.open")}
              expanded={isOpen}
              onPress={() => setIsOpen(!isOpen)}
            />
            {isOpen ? <OpenedPart /> : null}
          </ListSection>
        </KeyboardSafeActionLayout>
      )}
    </RootPage>
  )
}

const styles = StyleSheet.create({
  part: { minHeight: PART_HEIGHT, paddingVertical: Spacing.three },
})

const meta: GalleryMeta<ComponentProps<typeof KeyboardSafeActionLayout>> = {
  id: "keyboard-safe-action-layout",
  title: "gallery.keyboardSafeActionLayout.title",
  component: KeyboardSafeActionLayout,
  stories: ["Default", "FillsViewport", "LongStrings", "OpensInPlace"],
}

export default meta

export const Default: Story = {
  name: "gallery.keyboardSafeActionLayout.story.default",
  render: () => <FormFixture />,
}

export const FillsViewport: Story = {
  name: "gallery.keyboardSafeActionLayout.story.fillsViewport",
  render: () => <FormFixture fillsViewport />,
}

export const LongStrings: Story = {
  name: "gallery.keyboardSafeActionLayout.story.longStrings",
  render: () => <LongStringsFixture />,
}

export const OpensInPlace: Story = {
  name: "gallery.keyboardSafeActionLayout.story.opensInPlace",
  render: () => <OpensInPlaceFixture />,
}
