import { router } from "expo-router"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Alert, Platform, StyleSheet } from "react-native"

import {
  type MenuComponentRef,
  MenuView,
  SheetHeader,
} from "@/components/chrome"
import {
  ColorSwatchField,
  type ColorSwatchOption,
  ErrorNotice,
  haptics,
  KeyboardSafeActionLayout,
  ListCell,
  ListRow,
  ListSection,
  TextField,
} from "@/design"
import {
  normalizeHexColor,
  SUBJECT_EMOJIS,
  SUBJECT_NOTE_MAX_LENGTH,
  SUBJECT_TITLE_MAX_LENGTH,
  type SubjectEntry,
  useSubjectActions,
} from "@/features/subject-customization/data"
import { Spacing } from "@/theme"

import { SUBJECT_PALETTE, SUBJECT_SWATCH_NAME_KEYS } from "./subject-palette"

type EditorValues = {
  customTitle: string
  color: string
  emoji: string
  note: string
}

const NO_EMOJI = "none"

// Colors are compared in one canonical spelling (`#RRGGBB`, upper-case): a
// feed may deliver `#1565c0`, and the swatch for it must still read selected.
function canonicalColor(value: string | undefined): string {
  return normalizeHexColor(value) ?? ""
}

function initialValues(entry: SubjectEntry): EditorValues {
  return {
    customTitle: entry.override?.customTitle ?? "",
    color: canonicalColor(entry.override?.customColor ?? entry.feedColor),
    emoji: entry.override?.emoji ?? "",
    note: entry.override?.note ?? "",
  }
}

function isDirty(values: EditorValues, initial: EditorValues): boolean {
  return (
    values.customTitle.trim() !== initial.customTitle.trim() ||
    values.color !== initial.color ||
    values.emoji !== initial.emoji ||
    values.note.trim() !== initial.note.trim()
  )
}

// The subject editor sheet (the personal-event editor's posture): Cancel and
// Save in the native header, an inset-grouped form kept above the keyboard —
// name (with the feed code as the placeholder and footer, plus a one-tap
// "use the original name"), the curated swatch palette (the feed's own color
// first when it is not one of them), a native emoji menu, a persistent note,
// and a destructive "Reset" for a customized subject.
export function SubjectEditor({ entry }: { entry: SubjectEntry }) {
  const { t } = useTranslation()
  const [initial] = useState(() => initialValues(entry))
  const [values, setValues] = useState(initial)
  const [saving, setSaving] = useState(false)
  const inFlight = useRef(false)
  const emojiMenu = useRef<MenuComponentRef>(null)
  const { save, reset, failed } = useSubjectActions()
  const dirty = isDirty(values, initial)

  const update = <K extends keyof EditorValues>(
    key: K,
    value: EditorValues[K],
  ) => setValues((previous) => ({ ...previous, [key]: value }))

  const feedColor = canonicalColor(entry.feedColor)
  const swatches: ColorSwatchOption[] = [
    ...(feedColor !== "" && !SUBJECT_PALETTE.some((hex) => hex === feedColor)
      ? [{ color: feedColor, label: t("subjects.editor.colorOriginal") }]
      : []),
    ...SUBJECT_PALETTE.map((hex) => ({
      color: hex,
      label: t(SUBJECT_SWATCH_NAME_KEYS[hex]),
    })),
  ]

  const write = async (task: () => Promise<boolean>) => {
    if (inFlight.current) return
    inFlight.current = true
    setSaving(true)
    const ok = await task().finally(() => {
      inFlight.current = false
      setSaving(false)
    })
    if (ok) {
      haptics.success()
      router.back()
      return
    }
    haptics.error()
  }

  const onSave = () =>
    void write(() =>
      save({
        rawTitle: entry.rawTitle,
        customTitle: values.customTitle,
        // Picking the feed's own color back is "no custom color".
        customColor:
          values.color === "" || values.color === feedColor
            ? undefined
            : values.color,
        emoji: values.emoji,
        note: values.note,
      }),
    )

  const confirmReset = () => {
    haptics.warning()
    Alert.alert(
      t("subjects.editor.reset.title"),
      t("subjects.editor.reset.message", { code: entry.rawTitle }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("subjects.editor.reset.confirm"),
          style: "destructive",
          onPress: () => void write(() => reset(entry.key)),
        },
      ],
      Platform.OS === "android" ? { cancelable: true } : undefined,
    )
  }

  const selectedEmoji = SUBJECT_EMOJIS.find(
    (item) => item.emoji === values.emoji,
  )
  const emojiActions = [
    {
      id: NO_EMOJI,
      title: t("subjects.editor.emojiNone"),
      state: values.emoji === "" ? ("on" as const) : ("off" as const),
    },
    ...SUBJECT_EMOJIS.map((item) => ({
      id: item.emoji,
      title: `${item.emoji}  ${t(item.nameKey)}`,
      state: item.emoji === values.emoji ? ("on" as const) : ("off" as const),
    })),
  ]

  return (
    <>
      <SheetHeader
        testID="subject-editor"
        cancel={{
          label: t("subjects.editor.cancel"),
          onPress: () => router.back(),
          disabled: saving,
        }}
        save={{
          label: t("subjects.editor.save"),
          onPress: onSave,
          disabled: !dirty || saving,
        }}
        loading={saving}
        dismissDisabled={dirty || saving}
      />
      <KeyboardSafeActionLayout
        testID="subject-editor-responsive-owner"
        contentContainerStyle={styles.form}
      >
        {failed ? (
          <ErrorNotice
            testID="subject-editor-error"
            message={t("subjects.error")}
            compact
            style={styles.notice}
          />
        ) : null}

        <ListSection
          title={t("subjects.editor.nameSection")}
          footer={t("subjects.editor.originalCode", { code: entry.rawTitle })}
          testID="subject-editor-name-section"
        >
          <ListCell key="name" testID="subject-editor-name-cell">
            <TextField
              testID="subject-editor-name-input"
              variant="grouped"
              label=""
              accessibilityLabel={t("subjects.editor.nameLabel")}
              placeholder={entry.rawTitle}
              value={values.customTitle}
              onChangeText={(text) => update("customTitle", text)}
              maxLength={SUBJECT_TITLE_MAX_LENGTH}
              autoCapitalize="sentences"
              returnKeyType="done"
            />
          </ListCell>
          {values.customTitle.trim() === "" ? null : (
            <ListRow
              key="use-original"
              testID="subject-editor-use-original"
              label={t("subjects.editor.useOriginalName")}
              onPress={() => {
                haptics.selection()
                update("customTitle", "")
              }}
            />
          )}
        </ListSection>

        <ListSection testID="subject-editor-color-section">
          <ListCell testID="subject-editor-color-cell">
            <ColorSwatchField
              testID="subject-editor-color"
              variant="grouped"
              label={t("subjects.editor.colorLabel")}
              options={swatches}
              value={values.color}
              onChange={(color) => update("color", color)}
            />
          </ListCell>
        </ListSection>

        <ListSection testID="subject-editor-emoji-section">
          <MenuView
            ref={emojiMenu}
            actions={emojiActions}
            onPressAction={({ nativeEvent }) => {
              haptics.selection()
              update(
                "emoji",
                nativeEvent.event === NO_EMOJI ? "" : nativeEvent.event,
              )
            }}
          >
            <ListRow
              testID="subject-editor-emoji"
              label={t("subjects.editor.emojiLabel")}
              value={
                selectedEmoji === undefined
                  ? t("subjects.editor.emojiNone")
                  : `${selectedEmoji.emoji} ${t(selectedEmoji.nameKey)}`
              }
              hint={t("subjects.editor.emojiHint")}
              onPress={() => emojiMenu.current?.show()}
            />
          </MenuView>
        </ListSection>

        <ListSection
          title={t("subjects.editor.noteSection")}
          footer={t("subjects.editor.noteFooter")}
          testID="subject-editor-note-section"
        >
          <ListCell testID="subject-editor-note-cell">
            <TextField
              testID="subject-editor-note-input"
              variant="grouped"
              label=""
              accessibilityLabel={t("subjects.editor.noteLabel")}
              placeholder={t("subjects.editor.notePlaceholder")}
              value={values.note}
              onChangeText={(text) => update("note", text)}
              maxLength={SUBJECT_NOTE_MAX_LENGTH}
              multiline
            />
          </ListCell>
        </ListSection>

        {entry.customized ? (
          <ListSection testID="subject-editor-reset-section">
            <ListRow
              testID="subject-editor-reset"
              label={t("subjects.editor.reset.action")}
              destructive
              disabled={saving}
              onPress={confirmReset}
            />
          </ListSection>
        ) : null}
      </KeyboardSafeActionLayout>
    </>
  )
}

// The sections space themselves (ListSection's bottom margin), as in a SwiftUI
// Form; the layout's field gap would double it.
const styles = StyleSheet.create({
  form: { gap: 0 },
  notice: { marginBottom: Spacing.three },
})
