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

import { type MenuComponentRef, MenuView } from "@/components/chrome"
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
import {
  type ChecklistItem,
  useChecklist,
  useChecklistActions,
} from "@/features/event-checklists/data"
import {
  ChevronMaxFontScale,
  IconSize,
  ListGeometry,
  MinTouchTarget,
  Spacing,
  StateOpacity,
  TypeRamp,
  useTheme,
} from "@/theme"

// The interactive checklist section — the EDIT half of event details (ADR 024),
// drawn as an Apple Reminders-style inset-grouped card. Each item is a borderless
// ListCell row: a circular check, an inline multi-line note, and a trailing `•••`
// native menu (Move up / Move down / Delete). The row also swipes open a red
// Delete action, and every row command is a custom accessibility action on the
// note, so VoiceOver / TalkBack users keep reorder and delete. The card ends with
// a borderless "+ Add item" row that auto-focuses the new item (D6). Reads the
// reactive ordered list through the event-checklists data sub-barrel (B-1).

const CHECK_SIZE = IconSize.xlarge - Spacing.one

type RowCommand = "move-up" | "move-down" | "delete"

export function EventChecklist({ eventUid }: { eventUid: string }) {
  const { t } = useTranslation()
  const items = useChecklist(eventUid)
  const { add, setContent, setChecked, moveUp, moveDown, remove, failed } =
    useChecklistActions(eventUid, items)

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
        {items.map((item, index) => (
          <ChecklistRow
            key={item.uuid}
            item={item}
            isFirst={index === 0}
            isLast={index === items.length - 1}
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
  isFirst,
  isLast,
  autoFocus,
  onAutoFocused,
  onContentChange,
  onToggle,
  onMoveUp,
  onMoveDown,
  onRemove,
}: {
  item: ChecklistItem
  isFirst: boolean
  isLast: boolean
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
  const menuRef = useRef<MenuComponentRef>(null)
  const [text, onType] = useDraftContent(item.content, onContentChange)

  // Auto-focus the newly-added item (D6) — focus once the live read renders the
  // new row, then hand the one-shot request back so the parent clears it. A
  // callback ref here re-focused on EVERY render while autoFocus stayed true,
  // ripping focus back from any other row and reopening the keyboard (G3-C5).
  useEffect(() => {
    if (!autoFocus) return
    inputRef.current?.focus()
    onAutoFocused()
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

  // Reorder and delete stay reachable without a swipe or the menu: the note
  // carries them as custom actions (VoiceOver rotor / TalkBack actions menu).
  const accessibilityActions = [
    ...(isFirst ? [] : [{ name: "move-up", label: labels["move-up"] }]),
    ...(isLast ? [] : [{ name: "move-down", label: labels["move-down"] }]),
    { name: "delete", label: labels.delete },
  ]

  return (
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
      <ListCell testID={`checklist-row-${item.uuid}`} leadingWidth={CHECK_SIZE}>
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
              color={item.isChecked ? theme.primary : theme.textTertiary}
              scaling="text"
              maxFontSizeMultiplier={ChevronMaxFontScale}
              testID={`checklist-check-icon-${item.uuid}`}
            />
          </Pressable>

          <TextInput
            ref={inputRef}
            accessibilityLabel={t("eventChecklist.item.contentLabel")}
            accessibilityActions={accessibilityActions}
            onAccessibilityAction={(event: AccessibilityActionEvent) =>
              run(event.nativeEvent.actionName)
            }
            value={text}
            onChangeText={onType}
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
              item.isChecked
                ? { color: theme.textSecondary, ...styles.checkedText }
                : { color: theme.text },
            ]}
            testID={`checklist-input-${item.uuid}`}
          />

          <MenuView
            ref={menuRef}
            actions={[
              {
                id: "move-up",
                title: labels["move-up"],
                image: "arrow.up",
                attributes: { disabled: isFirst },
              },
              {
                id: "move-down",
                title: labels["move-down"],
                image: "arrow.down",
                attributes: { disabled: isLast },
              },
              {
                id: "delete",
                title: t("eventChecklist.item.delete"),
                image: "trash",
                attributes: { destructive: true },
              },
            ]}
            onPressAction={({ nativeEvent }) => run(nativeEvent.event)}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("eventChecklist.item.actionsLabel")}
              hitSlop={Spacing.one}
              onPress={() => menuRef.current?.show()}
              style={styles.more}
              testID={`checklist-more-${item.uuid}`}
            >
              <Icon
                ios="ellipsis"
                android="more_horiz"
                size={IconSize.large}
                color={theme.textTertiary}
                scaling="text"
                maxFontSizeMultiplier={ChevronMaxFontScale}
              />
            </Pressable>
          </MenuView>
        </View>
      </ListCell>
    </SwipeableRow>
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
    paddingBottom:
      Platform.OS === "ios" ? Spacing.one + Spacing.half : Spacing.two,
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
  },
  input: {
    flex: 1,
    padding: 0,
    paddingTop: Platform.OS === "ios" ? Spacing.half : 0,
    ...TypeRamp.body.style,
  },
  checkedText: { textDecorationLine: "line-through" },
  more: {
    minWidth: MinTouchTarget - Spacing.three,
    minHeight: CHECK_SIZE,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  addRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: ListGeometry.leadingGap - Spacing.one,
  },
  pressed: { opacity: StateOpacity.pressed },
  flex: { flex: 1 },
})
