import {
  getSubjectExamOverride,
  hasExamKeyword,
  type SubjectExamOverride,
} from "@timecalendar/client-core/exams"
import {
  SUBJECT_NOTE_MAX_LENGTH,
  SUBJECT_TITLE_MAX_LENGTH,
} from "@timecalendar/client-core/limits"
import {
  normalizeHexColor,
  type SubjectKey,
} from "@timecalendar/client-core/subjects"
import { router } from "expo-router"
import { type ComponentProps, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Alert, Platform, StyleSheet, View } from "react-native"

import {
  FullWidthMenuView,
  type MenuComponentRef,
  MenuView,
  SheetHeader,
} from "@/components/chrome"
import {
  Badge,
  ColorSwatchField,
  type ColorSwatchOption,
  ErrorNotice,
  EventAccentBar,
  EventRowSurface,
  EventSurfaceText,
  haptics,
  KeyboardSafeActionLayout,
  ListCell,
  ListRow,
  ListSection,
  pageBlockStyle,
  TextField,
} from "@/design"
import { AccountItemNotice } from "@/features/account/ui/trouble/item-notice"
import {
  useExamOverrideActions,
  useExamOverrides,
} from "@/features/calendar/data"
import {
  SUBJECT_EMOJIS,
  type SubjectEntry,
  type SubjectOverrideInput,
  useSubjectActions,
} from "@/features/subject-customization/data"
import { Spacing } from "@/theme"

import { SUBJECT_PALETTE, SUBJECT_SWATCH_NAME_KEYS } from "./subject-palette"

type EditorValues = {
  customTitle: string
  color: string
  emoji: string
  note: string
  examRule: SubjectExamOverride
}

const NO_EMOJI = "none"

// Colors are compared in one canonical spelling (`#RRGGBB`, upper-case): a
// feed may deliver `#1565c0`, and the swatch for it must still read selected.
function canonicalColor(value: string | undefined): string {
  return normalizeHexColor(value) ?? ""
}

function initialValues(
  entry: SubjectEntry,
  examRule: SubjectExamOverride,
): EditorValues {
  return {
    customTitle: entry.override?.customTitle ?? "",
    color: canonicalColor(entry.override?.customColor ?? entry.feedColor),
    emoji: entry.override?.emoji ?? "",
    note: entry.override?.note ?? "",
    examRule,
  }
}

/** The fields the student changed since the form opened: all that a save writes. */
function changedSubjectFields(
  values: EditorValues,
  initial: EditorValues,
  feedColor: string,
): Omit<SubjectOverrideInput, "rawTitle"> {
  const { customTitle, color, emoji, note } = values
  return {
    ...(customTitle.trim() !== initial.customTitle.trim() && { customTitle }),
    // Picking the feed's own color back is "no custom color".
    ...(color !== initial.color && {
      customColor: color === "" || color === feedColor ? undefined : color,
    }),
    ...(emoji !== initial.emoji && { emoji }),
    ...(note.trim() !== initial.note.trim() && { note }),
  }
}

function previewMetadata(entry: SubjectEntry, values: EditorValues) {
  const color =
    values.color || entry.feedColor || entry.color || SUBJECT_PALETTE[4]
  const baseTitle =
    values.customTitle.trim().length > 0
      ? values.customTitle.trim()
      : entry.rawTitle
  const title = values.emoji !== "" ? `${values.emoji} ${baseTitle}` : baseTitle
  const showExamBadge =
    values.examRule === "forced" ||
    (values.examRule === "auto" &&
      (hasExamKeyword(baseTitle) || hasExamKeyword(entry.rawTitle)))
  return { color, title, showExamBadge }
}

function applySubjectExamRule(
  rule: SubjectExamOverride,
  key: SubjectKey,
  actions: ReturnType<typeof useExamOverrideActions>,
): boolean {
  if (rule === "forced") return actions.markBySubject(key) !== undefined
  if (rule === "dismissed") return actions.dismissBySubject(key) !== undefined
  return actions.clearBySubject(key) !== undefined
}

function SubjectTilePreview({
  color,
  title,
  showExamBadge,
}: {
  color: string
  title: string
  showExamBadge: boolean
}) {
  const { t } = useTranslation()
  return (
    <ListSection
      title={t("subjects.editor.previewSection")}
      testID="subject-editor-preview-section"
    >
      <ListCell testID="subject-editor-preview-cell">
        <EventRowSurface
          eventColor={color}
          tinted
          testID="subject-editor-preview-tile"
          style={styles.previewTile}
        >
          <EventAccentBar testID="subject-editor-preview-bar" />
          <View style={styles.previewText}>
            <EventSurfaceText
              type="headline"
              numberOfLines={2}
              testID="subject-editor-preview-title"
            >
              {title}
            </EventSurfaceText>
            <View style={styles.previewMeta}>
              <EventSurfaceText type="footnote" numberOfLines={1}>
                {t("subjects.editor.previewSampleTime")}
              </EventSurfaceText>
              {showExamBadge ? (
                <Badge
                  testID="subject-editor-preview-exam-badge"
                  label={t("eventDetails.exam.badge")}
                  tone="onEventSurface"
                  size="small"
                  accessibilityLabel={t("eventDetails.exam.badge")}
                />
              ) : null}
            </View>
          </View>
        </EventRowSurface>
      </ListCell>
    </ListSection>
  )
}

function SubjectMetaSection({
  emoji,
  examRule,
  onEmojiChange,
  onExamRuleChange,
}: {
  emoji: string
  examRule: SubjectExamOverride
  onEmojiChange: (emoji: string) => void
  onExamRuleChange: (rule: SubjectExamOverride) => void
}) {
  const { t } = useTranslation()
  const emojiMenu = useRef<MenuComponentRef>(null)
  const examMenu = useRef<MenuComponentRef>(null)

  const selectedEmoji = SUBJECT_EMOJIS.find((item) => item.emoji === emoji)
  const emojiActions = [
    {
      id: NO_EMOJI,
      title: t("subjects.editor.emojiNone"),
      state: emoji === "" ? ("on" as const) : ("off" as const),
    },
    ...SUBJECT_EMOJIS.map((item) => ({
      id: item.emoji,
      title: `${item.emoji}  ${t(item.nameKey)}`,
      state: item.emoji === emoji ? ("on" as const) : ("off" as const),
    })),
  ]

  const examActionsList = [
    {
      id: "auto",
      title: t("subjects.editor.examAuto"),
      state: examRule === "auto" ? ("on" as const) : ("off" as const),
    },
    {
      id: "forced",
      title: t("subjects.editor.examAlways"),
      state: examRule === "forced" ? ("on" as const) : ("off" as const),
    },
    {
      id: "dismissed",
      title: t("subjects.editor.examNever"),
      state: examRule === "dismissed" ? ("on" as const) : ("off" as const),
    },
  ]

  const examRuleLabel =
    examRule === "forced"
      ? t("subjects.editor.examAlways")
      : examRule === "dismissed"
        ? t("subjects.editor.examNever")
        : t("subjects.editor.examAuto")

  return (
    <ListSection testID="subject-editor-emoji-section">
      <RowMenuView
        key="emoji-menu"
        testID="subject-editor-emoji-menu"
        ref={emojiMenu}
        actions={emojiActions}
        onPressAction={({ nativeEvent }) => {
          haptics.selection()
          onEmojiChange(nativeEvent.event === NO_EMOJI ? "" : nativeEvent.event)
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
      </RowMenuView>
      <RowMenuView
        key="exam-menu"
        testID="subject-editor-exam-menu"
        ref={examMenu}
        actions={examActionsList}
        onPressAction={({ nativeEvent }) => {
          const next = nativeEvent.event
          if (next === "auto" || next === "forced" || next === "dismissed") {
            haptics.selection()
            onExamRuleChange(next)
          }
        }}
      >
        <ListRow
          testID="subject-editor-exam-rule"
          label={t("subjects.editor.examLabel")}
          value={examRuleLabel}
          hint={t("subjects.editor.examHint")}
          onPress={() => examMenu.current?.show()}
        />
      </RowMenuView>
    </ListSection>
  )
}

// The subject editor sheet (the personal-event editor's posture): Cancel and
// Save in the native header, a live calendar tile preview, then an inset-grouped
// form kept above the keyboard — name, curated color swatches, emoji & exam
// rule menus, a persistent note, and a destructive "Reset".
export function SubjectEditor({ entry }: { entry: SubjectEntry }) {
  const { t } = useTranslation()
  const examOverrides = useExamOverrides()
  const examActions = useExamOverrideActions()
  // A key already, stored or made from the feed title: never compute it again.
  const subjectKey = entry.key as SubjectKey
  const initialExamRule = getSubjectExamOverride(examOverrides, subjectKey)
  const [initial] = useState(() => initialValues(entry, initialExamRule))
  const [values, setValues] = useState(initial)
  const [saving, setSaving] = useState(false)
  const inFlight = useRef(false)
  const { save, reset, failed } = useSubjectActions()
  const update = <K extends keyof EditorValues>(
    key: K,
    value: EditorValues[K],
  ) => setValues((previous) => ({ ...previous, [key]: value }))

  const feedColor = canonicalColor(entry.feedColor)
  const changed = changedSubjectFields(values, initial, feedColor)
  const isSubjectChanged = Object.keys(changed).length > 0
  const dirty = isSubjectChanged || values.examRule !== initial.examRule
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
    void write(async () => {
      const subjectOk = isSubjectChanged
        ? await save({ key: entry.key, rawTitle: entry.rawTitle, ...changed })
        : true
      if (!subjectOk) return false
      if (values.examRule !== initial.examRule) {
        return applySubjectExamRule(values.examRule, subjectKey, examActions)
      }
      return true
    })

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
          onPress: () =>
            void write(async () => {
              const ok = await reset(entry.key)
              if (ok && initialExamRule !== "auto") {
                return examActions.clearBySubject(subjectKey) !== undefined
              }
              return ok
            }),
        },
      ],
      Platform.OS === "android" ? { cancelable: true } : undefined,
    )
  }

  const preview = previewMetadata(entry, values)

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
      <KeyboardSafeActionLayout testID="subject-editor-responsive-owner">
        {failed || examActions.failed ? (
          <ErrorNotice
            testID="subject-editor-error"
            message={t("subjects.error")}
            compact
            style={pageBlockStyle}
          />
        ) : null}

        <AccountItemNotice
          item={{ kind: "subject", subject: subjectKey }}
          style={pageBlockStyle}
        />

        <SubjectTilePreview
          color={preview.color}
          title={preview.title}
          showExamBadge={preview.showExamBadge}
        />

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

        <SubjectMetaSection
          emoji={values.emoji}
          examRule={values.examRule}
          onEmojiChange={(next) => update("emoji", next)}
          onExamRuleChange={(next) => update("examRule", next)}
        />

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

        {entry.customized || initialExamRule !== "auto" ? (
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

// The emoji and exam rows open their menus on tap. On iOS the context menu
// hosts its trigger as its own layout root, where a grouped row would shrink
// to its text, so FullWidthMenuView gives it the section's width.
function RowMenuView(props: ComponentProps<typeof MenuView>) {
  return Platform.OS === "ios" ? (
    <FullWidthMenuView {...props} />
  ) : (
    <MenuView {...props} />
  )
}

const styles = StyleSheet.create({
  previewTile: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.twoHalf,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.twoHalf,
  },
  previewText: {
    flex: 1,
    gap: Spacing.half,
  },
  previewMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
})
