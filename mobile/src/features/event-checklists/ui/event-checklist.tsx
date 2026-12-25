import {
  type ComponentRef,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"
import {
  type AccessibilityActionEvent,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native"

import {
  ErrorNotice,
  haptics,
  Icon,
  ListCell,
  ListSection,
  ListSectionHeader,
  SwipeableRow,
  ThemedText,
} from "@/design"
import { AccountItemNotice } from "@/features/account/ui/trouble/item-notice"
import {
  type ChecklistItem,
  useChecklist,
  useChecklistActions,
} from "@/features/event-checklists/data"
import { useColorScheme } from "@/hooks/use-color-scheme"
import {
  ChevronMaxFontScale,
  IconSize,
  ListGeometry,
  PageRhythm,
  readableClassAccent,
  Spacing,
  StateOpacity,
  TypeRamp,
  useTheme,
} from "@/theme"

import {
  type ChecklistDrag,
  ReorderableRow,
  useChecklistReorder,
} from "./checklist-reorder"

// The interactive checklist section — the EDIT half of event details (ADR 024),
// drawn as an Apple Reminders-style inset-grouped card. Each item is a borderless
// ListCell row driven by native gestures alone, as in Reminders / Google Tasks:
// tap the circle to check, tap the note to edit, swipe left for a red Delete,
// and hold ~250 ms to lift the row and drag it to a new place. Reorder and
// delete are also custom accessibility actions on the note, so VoiceOver /
// TalkBack users keep both without a drag or a swipe. The card ends with a
// borderless "+ Add item" row that auto-focuses the new item (D6). Reads the
// reactive ordered list through the event-checklists data sub-barrel (B-1).

const CHECK_SIZE = IconSize.xlarge - Spacing.one

type RowCommand = "move-up" | "move-down" | "delete"

export function EventChecklist({
  eventUid,
  eventColor,
  onReorderActiveChange,
}: {
  eventUid: string
  /** Owning event hex color; tints the check rings to match Home & Tasks Hub. */
  eventColor?: string | undefined
  /** A row was lifted (true) or let go (false); the screen locks its scroll. */
  onReorderActiveChange?: ((active: boolean) => void) | undefined
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  const checkTint =
    eventColor === undefined
      ? undefined
      : readableClassAccent(
          eventColor,
          scheme,
          theme.surfaceGrouped,
          theme.outline,
        )
  const items = useChecklist(eventUid)
  const {
    add,
    setContent,
    setChecked,
    moveUp,
    moveDown,
    reorder,
    remove,
    failed,
  } = useChecklistActions(eventUid, items)
  const { rows, rowKey, drag, committedDragId, reduceMotion } =
    useChecklistReorder({
      items,
      onReorder: reorder,
      onActiveChange: onReorderActiveChange,
    })

  // The uuid of the just-added item to auto-focus when it appears in the live read.
  const [focusUuid, setFocusUuid] = useState<string | undefined>(undefined)

  const onAdd = useCallback(async () => {
    const uuid = await add()
    if (uuid !== undefined) setFocusUuid(uuid)
  }, [add])

  // Focus is a one-shot request: clear it once the new row consumed it, so no
  // later re-render (typing elsewhere, a toggle, a reorder) steals focus back.
  // The React Compiler keeps this stable (it only closes over a state setter).
  const onAutoFocused = () => setFocusUuid(undefined)

  const completed = items.filter((item) => item.isChecked).length

  return (
    <View testID="checklist-section">
      <View style={styles.header}>
        <ListSectionHeader
          title={t("eventChecklist.title")}
          style={styles.headerTitle}
          testID="checklist-title"
        />
        {items.length > 0 && (
          <ThemedText
            type="footnote"
            tone="secondary"
            accessibilityLabel={t("eventChecklist.progress.completed", {
              completed,
              total: items.length,
            })}
            style={styles.headerProgress}
            testID="checklist-progress"
          >
            {`${completed}/${items.length}`}
          </ThemedText>
        )}
      </View>

      {failed && (
        <ErrorNotice
          compact
          message={t("eventChecklist.error.writeFailed")}
          style={styles.error}
        />
      )}

      <ListSection
        footer={items.length === 0 ? t("eventChecklist.empty") : undefined}
        testID="checklist-card"
      >
        {rows.map((item, index) => (
          <ChecklistRow
            key={rowKey(item.uuid)}
            item={item}
            checkTint={checkTint}
            isFirst={index === 0}
            isLast={index === rows.length - 1}
            // A lone item has nowhere to go, so it never lifts.
            canReorder={rows.length >= 2}
            drag={drag}
            committedDragId={committedDragId}
            reduceMotion={reduceMotion}
            autoFocus={item.uuid === focusUuid}
            onAutoFocused={onAutoFocused}
            onContentChange={(text) => setContent(item.uuid, text)}
            onToggle={() => {
              haptics.selection()
              setChecked(item.uuid, !item.isChecked)
            }}
            onMoveUp={() => moveUp(item.uuid)}
            onMoveDown={() => moveDown(item.uuid)}
            onRemove={() => remove(item.uuid)}
          />
        ))}
        <AddItemRow key="checklist-add" onAdd={onAdd} />
      </ListSection>
    </View>
  )
}

function AddItemRow({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation()
  const theme = useTheme()
  return (
    <ListCell testID="checklist-add-row" leadingWidth={CHECK_SIZE}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("eventChecklist.addLabel")}
        onPress={onAdd}
        style={({ pressed }) => [styles.addRow, pressed && styles.pressed]}
        testID="checklist-add"
      >
        <Icon
          ios="plus.circle.fill"
          android="add_circle"
          size={CHECK_SIZE}
          color={theme.primaryStrong}
          scaling="text"
          maxFontSizeMultiplier={ChevronMaxFontScale}
        />
        <ThemedText tone="action" style={styles.flex}>
          {t("eventChecklist.add")}
        </ThemedText>
      </Pressable>
    </ListCell>
  )
}

function ChecklistRow({
  item,
  checkTint,
  isFirst,
  isLast,
  canReorder,
  drag,
  committedDragId,
  reduceMotion,
  autoFocus,
  onAutoFocused,
  onContentChange,
  onToggle,
  onMoveUp,
  onMoveDown,
  onRemove,
}: {
  item: ChecklistItem
  checkTint?: string | undefined
  isFirst: boolean
  isLast: boolean
  canReorder: boolean
  drag: ChecklistDrag
  committedDragId: number
  reduceMotion: boolean
  autoFocus: boolean
  onAutoFocused: () => void
  onContentChange: (text: string) => void
  onToggle: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null)
  const [text, onType] = useDraftContent(item.content, onContentChange)
  // A hold on the note being edited places the text cursor (Reminders), so the
  // focused row does not lift. Only gates the drag: the draft never reads it.
  const [editing, setEditing] = useState(false)
  const canLift = canReorder && !editing

  // On Android a focus call can run before the new field is on the screen: the
  // system then refuses the keyboard, and the page does not scroll to the field.
  // So a field drawn for the new item asks by itself, once, when it arrives.
  // Kept from the first render, because the request below is cleared at once.
  const [arrivesFocused] = useState(Platform.OS === "android" && autoFocus)

  // Auto-focus the newly-added item (D6) — focus once the live read renders the
  // new row, then hand the one-shot request back so the parent clears it. A
  // callback ref here re-focused on EVERY render while autoFocus stayed true,
  // ripping focus back from any other row and reopening the keyboard (G3-C5).
  useEffect(() => {
    if (autoFocus && !arrivesFocused) inputRef.current?.focus()
  }, [autoFocus, arrivesFocused])
  useEffect(() => {
    if (autoFocus) onAutoFocused()
  }, [autoFocus, onAutoFocused])

  const labels: Record<RowCommand, string> = {
    "move-up": t("eventChecklist.item.moveUpLabel"),
    "move-down": t("eventChecklist.item.moveDownLabel"),
    delete: t("eventChecklist.item.removeLabel"),
  }

  const deleteItem = () => {
    haptics.impactMedium()
    onRemove()
  }

  const run = (command: string) => {
    if (command === "move-up" && !isFirst) onMoveUp()
    else if (command === "move-down" && !isLast) onMoveDown()
    else if (command === "delete") deleteItem()
  }

  // Reorder and delete stay reachable without a drag or a swipe: the note
  // carries them as custom actions (VoiceOver rotor / TalkBack actions menu).
  const accessibilityActions = [
    ...(isFirst ? [] : [{ name: "move-up", label: labels["move-up"] }]),
    ...(isLast ? [] : [{ name: "move-down", label: labels["move-down"] }]),
    { name: "delete", label: labels.delete },
  ]

  return (
    <ReorderableRow
      uuid={item.uuid}
      drag={drag}
      committedDragId={committedDragId}
      reduceMotion={reduceMotion}
      enabled={canLift}
      testID={`checklist-slot-${item.uuid}`}
    >
      <SwipeableRow
        testID={`checklist-swipe-${item.uuid}`}
        trailingActions={[
          {
            id: "delete",
            label: t("eventChecklist.item.delete"),
            icon: { ios: "trash", android: "delete" },
            tone: "destructive",
            onPress: deleteItem,
          },
        ]}
      >
        <ListCell
          testID={`checklist-row-${item.uuid}`}
          leadingWidth={CHECK_SIZE}
        >
          <View style={styles.row}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: item.isChecked }}
              accessibilityLabel={t("eventChecklist.item.checkLabel")}
              hitSlop={Spacing.two}
              onPress={onToggle}
              style={styles.check}
              testID={`checklist-check-${item.uuid}`}
            >
              <Icon
                ios={item.isChecked ? "checkmark.circle.fill" : "circle"}
                android={
                  item.isChecked ? "check_circle" : "radio_button_unchecked"
                }
                size={CHECK_SIZE}
                color={
                  checkTint ??
                  (item.isChecked ? theme.primary : theme.textTertiary)
                }
                scaling="text"
                maxFontSizeMultiplier={ChevronMaxFontScale}
                testID={`checklist-check-icon-${item.uuid}`}
              />
            </Pressable>

            <TextInput
              ref={inputRef}
              autoFocus={arrivesFocused}
              accessibilityLabel={t("eventChecklist.item.contentLabel")}
              accessibilityActions={accessibilityActions}
              onAccessibilityAction={(event: AccessibilityActionEvent) =>
                run(event.nativeEvent.actionName)
              }
              onChangeText={onType}
              onFocus={() => setEditing(true)}
              onBlur={() => setEditing(false)}
              // Backspace in an empty note removes it, as in Reminders.
              onKeyPress={({ nativeEvent }) => {
                if (nativeEvent.key === "Backspace" && text.length === 0)
                  deleteItem()
              }}
              placeholder={t("eventChecklist.item.placeholder")}
              placeholderTextColor={theme.textTertiary}
              selectionColor={theme.primary}
              // A note wraps and grows like Flutter's `maxLines: null` field (G7-#4):
              // Return inserts a line break, the row grows instead of scrolling the
              // text inside a one-line box, and Android pins wrapped lines to the top.
              multiline
              submitBehavior="newline"
              scrollEnabled={false}
              textAlignVertical="top"
              style={[
                styles.input,
                { color: item.isChecked ? theme.textSecondary : theme.text },
              ]}
              testID={`checklist-input-${item.uuid}`}
            >
              {/* The strike goes on the note's text, never on the input's own
                  style: iOS recycles native text inputs across screens, and a
                  `line-through` input style survived into the next field's
                  placeholder (the Formation field showed a struck-through
                  "L3 Informatique"). */}
              <ThemedText
                type="body"
                tone={item.isChecked ? "secondary" : "primary"}
                style={item.isChecked ? styles.checkedText : undefined}
                testID={`checklist-text-${item.uuid}`}
              >
                {text}
              </ThemedText>
            </TextInput>

            {/* A text field of Android takes the touch as soon as the finger
                lands, which cancels the drag of its row, then a hold selects a
                word. So the touch of a row at rest never reaches the field: a
                tap opens the note with the cursor at its end, a hold lifts. */}
            {Platform.OS === "android" && canLift && (
              <Pressable
                accessible={false}
                importantForAccessibility="no"
                focusable={false}
                onPress={() => {
                  inputRef.current?.setSelection(text.length, text.length)
                  inputRef.current?.focus()
                }}
                style={StyleSheet.absoluteFill}
                testID={`checklist-open-${item.uuid}`}
              />
            )}
          </View>
          <AccountItemNotice
            item={{ kind: "task", id: item.uuid }}
            style={styles.accountNotice}
          />
        </ListCell>
      </SwipeableRow>
    </ReorderableRow>
  )
}

// The row's inline input owns the text being typed; the live value only feeds it
// back when it is NOT this row's own echo.
//
// `content` here comes from the useLiveQuery read over `checklist_items`, so it
// trails every keystroke by a full round-trip (JS → async SQLite write → live-query
// re-emit → re-render). Binding the input straight to it made a keystroke that
// landed inside that window get clobbered when the stale value snapped back —
// characters vanished silently and the truncated note was persisted (TIM-268).
//
// So: the draft is the input's value, each keystroke writes through, and an
// incoming live value is adopted only when this row never wrote it (a genuine
// external change). Matching values are our own echoes — possibly several writes
// behind — and are dropped along with everything that preceded them. No focus
// tracking: a missed focus/blur event would silently bring the data loss back.
function useDraftContent(
  content: string,
  onContentChange: (text: string) => void,
): [string, (text: string) => void] {
  const [draft, setDraft] = useState(content)
  const written = useRef<string[]>([])

  useEffect(() => {
    const echo = written.current.indexOf(content)
    if (echo !== -1) {
      written.current = written.current.slice(echo + 1)
      return
    }
    written.current = []
    setDraft(content)
  }, [content])

  const onType = useCallback(
    (text: string) => {
      written.current = [...written.current, text]
      setDraft(text)
      onContentChange(text)
    },
    [onContentChange],
  )

  return [draft, onType]
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "flex-end",
  },
  headerTitle: { flex: 1 },
  headerProgress: {
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    paddingBottom: Platform.select(PageRhythm.sectionHeaderGap),
    fontVariant: ["tabular-nums"],
  },
  error: { marginBottom: Spacing.two },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: ListGeometry.leadingGap - Spacing.one,
  },
  check: {
    minHeight: CHECK_SIZE,
    justifyContent: "center",
    // Above the press area that covers the row on Android.
    ...Platform.select({ android: { zIndex: 1 } }),
  },
  input: {
    flex: 1,
    padding: 0,
    paddingTop: Platform.OS === "ios" ? Spacing.half : 0,
    ...TypeRamp.body.style,
  },
  accountNotice: {
    marginStart: CHECK_SIZE + ListGeometry.leadingGap - Spacing.one,
  },
  checkedText: { textDecorationLine: "line-through" },
  addRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: ListGeometry.leadingGap - Spacing.one,
  },
  pressed: { opacity: StateOpacity.pressed },
  flex: { flex: 1 },
})
