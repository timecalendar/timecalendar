import {
  type ComponentRef,
  type ReactNode,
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
  PlainRow,
  PlainRowTextStart,
  SwipeableRow,
  ThemedText,
} from "@/design"
import { AccountItemNotice } from "@/features/account/ui/trouble/item-notice"
import {
  type ChecklistItem,
  useChecklist,
  useChecklistActions,
} from "@/features/event-checklists/data"
import {
  canHoldDate,
  type DateToHold,
  type EventSeries,
} from "@/features/personal-events/data"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { useIncreasedContrast } from "@/hooks/use-increased-contrast"
import {
  ChevronMaxFontScale,
  IconSize,
  ListGeometry,
  MinTouchTarget,
  PageRhythm,
  readableClassAccent,
  resolveEventInk,
  Spacing,
  StateOpacity,
  TypeRamp,
  useIsAccessibilityTextSize,
  useTheme,
} from "@/theme"

import {
  type ChecklistDrag,
  ReorderableRow,
  useChecklistReorder,
} from "./checklist-reorder"

// The interactive checklist section — the EDIT half of event details (ADR 024),
// drawn as an Apple Reminders-style inset-grouped card on iPhone and as plain rows of
// the page on Android. Each item is a borderless row driven by native gestures alone, as
// in Reminders / Google Tasks:
// tap the circle to check, tap the note to edit, swipe left for a red Delete,
// and hold ~250 ms to lift the row and drag it to a new place. Reorder and
// delete are also custom accessibility actions on the note, so VoiceOver /
// TalkBack users keep both without a drag or a swipe. The list ends with a
// borderless "+ Add task" row that auto-focuses the new item (D6). Reads the
// reactive ordered list through the event-checklists data sub-barrel (B-1).

const CHECK_SIZE = IconSize.xlarge - Spacing.one
// The disc of a done task, as wide as the circle Material draws in its 24 dp box.
const CHECK_DISC = CHECK_SIZE - Spacing.one

// The icons of a plain page keep their size, so its texts stay in one column at any text
// size. In a card the circle grows with its text.
const CHECK_SCALING =
  Platform.OS === "android"
    ? ({ scaling: "fixed" } as const)
    : ({ scaling: "text", maxFontSizeMultiplier: ChevronMaxFontScale } as const)

/**
 * At the accessibility text sizes of iPhone the circle stands over its text, so a long
 * word has the whole card and is not cut in two. The rows of Android have a fixed column.
 */
function useStacksCheck(): boolean {
  const accessibilitySize = useIsAccessibilityTextSize()
  return Platform.OS === "ios" && accessibilitySize
}

type RowCommand = "move-up" | "move-down" | "delete"

export function EventChecklist({
  eventUid,
  date,
  series,
  isAway = false,
  eventColor,
  before,
  onReorderActiveChange,
  onUnsavedText,
}: {
  eventUid: string
  /** The date on screen, for an event of the student. */
  date?: DateToHold | undefined
  /** For an event that repeats: its tasks are those of one date. */
  series?: EventSeries | undefined
  /** The date is missing: what the student does is not written. */
  isAway?: boolean | undefined
  /** What parts the tasks from the facts, when there is something to part. */
  before?: ReactNode
  /** Owning event hex color; tints the check rings to match Home & Tasks Hub. */
  eventColor?: string | undefined
  /** A row was lifted (true) or let go (false); the screen locks its scroll. */
  onReorderActiveChange?: ((active: boolean) => void) | undefined
  /** Whether a text that the student typed goes away with the screen. */
  onUnsavedText?: ((isUnsaved: boolean) => void) | undefined
}) {
  const { t } = useTranslation()
  const tint = useChecklistTint(eventColor)
  const saved = useChecklist(eventUid, date?.day)
  const {
    add,
    setContent,
    setChecked,
    moveUp,
    moveDown,
    reorder,
    remove,
    unsaved,
    hasUnsavedText,
    failed,
    hasChanged,
  } = useChecklistActions(date ?? eventUid, saved, isAway)
  useEffect(() => {
    if (!hasUnsavedText || !onUnsavedText) return
    onUnsavedText(true)
    return () => onUnsavedText(false)
  }, [hasUnsavedText, onUnsavedText])
  const items = unsaved.length > 0 ? [...saved, ...unsaved] : saved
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

  const canAdd = canHoldDate({ series })
  if (!canAdd && items.length === 0) return null

  const completed = items.filter((item) => item.isChecked).length

  return (
    <View testID="checklist-section">
      {before}
      <ChecklistHeading
        title={t(
          series ? "eventChecklist.titleOfDate" : "eventChecklist.title",
        )}
        completed={completed}
        total={items.length}
      />

      {failed && (
        <ErrorNotice
          compact
          message={t(
            hasChanged
              ? "personalEvents.scope.eventChanged"
              : "eventChecklist.error.writeFailed",
          )}
          style={styles.error}
        />
      )}

      <ChecklistRows>
        {rows.map((item, index) => (
          <ChecklistRow
            key={rowKey(item.uuid)}
            item={item}
            checkTint={tint.check}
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
        {canAdd ? (
          <AddItemRow key="checklist-add" color={tint.add} onAdd={onAdd} />
        ) : null}
      </ChecklistRows>
    </View>
  )
}

/**
 * The colors of the circles and of the action that adds a task. On the plain page of
 * Android both take the color of the event, dark or light enough to be read as text. In
 * the card of iPhone the circles take it, and the action keeps the color of the app.
 */
function useChecklistTint(eventColor: string | undefined): {
  check: string | undefined
  add: string
} {
  const theme = useTheme()
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  const increasedContrast = useIncreasedContrast()
  if (Platform.OS === "android") {
    const ink =
      eventColor === undefined
        ? theme.actionText
        : resolveEventInk({
            color: eventColor,
            scheme,
            increasedContrast,
            page: theme.background,
          })
    return { check: ink, add: ink }
  }
  return {
    check:
      eventColor === undefined
        ? undefined
        : readableClassAccent(
            eventColor,
            scheme,
            theme.surfaceGrouped,
            theme.outline,
          ),
    add: theme.actionText,
  }
}

/** The name of the list, then how many tasks are done. */
function ChecklistHeading({
  title,
  completed,
  total,
}: {
  title: string
  completed: number
  total: number
}) {
  const { t } = useTranslation()
  const isAndroid = Platform.OS === "android"
  const progress =
    total === 0 ? null : (
      <ThemedText
        type={isAndroid ? "callout" : "footnote"}
        tone="secondary"
        accessibilityLabel={t("eventChecklist.progress.completed", {
          completed,
          total,
        })}
        style={isAndroid ? styles.tabular : styles.headerProgress}
        testID="checklist-progress"
      >
        {`${completed}/${total}`}
      </ThemedText>
    )

  if (isAndroid) {
    // On a plain page a heading with nothing under it reads as one more fact.
    if (total === 0) return null
    return (
      <View style={styles.plainHeader}>
        <ThemedText
          type="label"
          tone="secondary"
          accessibilityRole="header"
          style={styles.plainHeaderTitle}
          testID="checklist-title"
        >
          {title}
        </ThemedText>
        {progress}
      </View>
    )
  }

  return (
    <View style={styles.header}>
      <ListSectionHeader
        title={title}
        style={styles.headerTitle}
        testID="checklist-title"
      />
      {progress}
    </View>
  )
}

/** A card on iPhone. On Android the rows stand on the page. */
function ChecklistRows({ children }: { children: ReactNode }) {
  return Platform.OS === "android" ? (
    <View testID="checklist-card">{children}</View>
  ) : (
    <ListSection testID="checklist-card">{children}</ListSection>
  )
}

function AddItemRow({ color, onAdd }: { color: string; onAdd: () => void }) {
  const { t } = useTranslation()
  const theme = useTheme()
  const stacked = useStacksCheck()
  const isAndroid = Platform.OS === "android"
  const label = (
    <ThemedText type={isAndroid ? "headline" : "body"} style={{ color }}>
      {t("eventChecklist.add")}
    </ThemedText>
  )

  if (isAndroid) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("eventChecklist.addLabel")}
        android_ripple={{ color: theme.ripple, foreground: true }}
        onPress={onAdd}
        testID="checklist-add"
      >
        <PlainRow
          leading={
            <Icon
              android="add"
              size={CHECK_SIZE}
              color={color}
              scaling="fixed"
            />
          }
        >
          {label}
        </PlainRow>
      </Pressable>
    )
  }

  return (
    <ListCell
      testID="checklist-add-row"
      leadingWidth={stacked ? undefined : CHECK_SIZE}
      padded={false}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("eventChecklist.addLabel")}
        onPress={onAdd}
        style={({ pressed }) => [
          styles.addRow,
          stacked ? styles.stacked : styles.beside,
          pressed && styles.pressed,
        ]}
        testID="checklist-add"
      >
        <Icon
          ios="plus.circle.fill"
          size={CHECK_SIZE}
          color={theme.primaryStrong}
          iosCutoutColor={theme.onPrimary}
          scaling="text"
          maxFontSizeMultiplier={ChevronMaxFontScale}
        />
        <View style={!stacked && styles.flex}>{label}</View>
      </Pressable>
    </ListCell>
  )
}

/**
 * The circle of a task that is done, on Android: the symbols of the app are drawn as
 * outlines there, so the disc is a view and the check stands on it in the page's color.
 */
function FilledCheck({ color, testID }: { color: string; testID: string }) {
  const theme = useTheme()
  return (
    <View
      testID={testID}
      accessible={false}
      style={[styles.disc, { backgroundColor: color }]}
    >
      <Icon
        android="check"
        size={CHECK_DISC - Spacing.one}
        color={theme.background}
        scaling="fixed"
      />
    </View>
  )
}

/** The circle of a task. It has the name of the task; its state says done or not. */
function TaskCheck({
  uuid,
  name,
  checked,
  tint,
  onToggle,
}: {
  uuid: string
  name: string
  checked: boolean
  tint: string | undefined
  onToggle: () => void
}) {
  const theme = useTheme()
  const stacked = useStacksCheck()
  const color = tint ?? (checked ? theme.primary : theme.textTertiary)
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={name}
      hitSlop={(MinTouchTarget - CHECK_SIZE) / 2}
      onPress={onToggle}
      style={[styles.check, stacked && styles.checkOver]}
      testID={`checklist-check-${uuid}`}
    >
      {Platform.OS === "android" && checked ? (
        <FilledCheck color={color} testID={`checklist-check-icon-${uuid}`} />
      ) : (
        <Icon
          ios={checked ? "checkmark.circle.fill" : "circle"}
          android="radio_button_unchecked"
          size={CHECK_SIZE}
          color={color}
          {...CHECK_SCALING}
          testID={`checklist-check-icon-${uuid}`}
        />
      )}
    </Pressable>
  )
}

type TaskRowProps = { uuid: string; check: ReactNode; note: ReactNode }

/**
 * A task on the plain page of Android. All of its row opens the note, not only the line of
 * text: the note and the circle keep the touches that land on them, and a scroll cancels
 * the others. `onOpen` puts the cursor in the note; the note being edited has none, so a
 * touch beside its text leaves the cursor and the keyboard alone. `covered` is a row that
 * can lift. A screen reader has the note itself, so it finds neither of the two areas.
 */
function PlainTaskRow({
  uuid,
  check,
  note,
  onOpen,
  covered,
}: TaskRowProps & { onOpen: (() => void) | undefined; covered: boolean }) {
  return (
    <Pressable
      accessible={false}
      importantForAccessibility="no"
      focusable={false}
      onPress={onOpen}
      testID={`checklist-row-${uuid}`}
    >
      <PlainRow leading={check}>
        {note}
        <AccountItemNotice item={{ kind: "task", id: uuid }} />
      </PlainRow>
      {/* A text field of Android takes the touch as soon as the finger
          lands, which cancels the drag of its row, then a hold selects a
          word. So the touch of a row at rest never reaches the field: a
          tap opens the note with the cursor at its end, a hold lifts. */}
      {covered && (
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          focusable={false}
          onPress={onOpen}
          style={styles.openNote}
          testID={`checklist-open-${uuid}`}
        />
      )}
    </Pressable>
  )
}

/** A task in the card of iPhone. */
function CardTaskRow({ uuid, check, note }: TaskRowProps) {
  const stacked = useStacksCheck()
  return (
    <ListCell
      testID={`checklist-row-${uuid}`}
      leadingWidth={stacked ? undefined : CHECK_SIZE}
    >
      <View
        style={stacked ? styles.stacked : [styles.beside, styles.onTop]}
        testID={`checklist-line-${uuid}`}
      >
        {check}
        <View style={!stacked && styles.flex}>{note}</View>
      </View>
      <AccountItemNotice
        item={{ kind: "task", id: uuid }}
        style={!stacked && styles.accountNotice}
      />
    </ListCell>
  )
}

function ChecklistRow({
  item,
  checkTint: tint,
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

  const openNote = () => {
    inputRef.current?.setSelection(text.length, text.length)
    inputRef.current?.focus()
  }

  const check = (
    <TaskCheck
      uuid={item.uuid}
      name={text.trim() || t("eventChecklist.item.emptyLabel")}
      checked={item.isChecked}
      tint={tint}
      onToggle={onToggle}
    />
  )

  const note = (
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
        if (nativeEvent.key === "Backspace" && text.length === 0) deleteItem()
      }}
      placeholder={t("eventChecklist.item.placeholder")}
      placeholderTextColor={theme.textSecondary}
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
  )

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
        {Platform.OS === "android" ? (
          <PlainTaskRow
            uuid={item.uuid}
            check={check}
            note={note}
            onOpen={editing ? undefined : openNote}
            covered={canLift}
          />
        ) : (
          <CardTaskRow uuid={item.uuid} check={check} note={note} />
        )}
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
  // Over the notes, closer to them than to the line above.
  plainHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    paddingTop: Spacing.twoHalf,
    paddingStart: PlainRowTextStart,
    paddingEnd: ListGeometry.rowPaddingHorizontal,
  },
  plainHeaderTitle: { flex: 1 },
  tabular: { fontVariant: ["tabular-nums"] },
  headerTitle: { flex: 1 },
  headerProgress: {
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    paddingBottom: Platform.select(PageRhythm.sectionHeaderGap),
    fontVariant: ["tabular-nums"],
  },
  error: {
    marginBottom: Spacing.two,
    ...Platform.select({
      android: { marginHorizontal: ListGeometry.rowPaddingHorizontal },
    }),
  },
  beside: {
    flexDirection: "row",
    alignItems: "center",
    gap: ListGeometry.leadingGap - Spacing.one,
  },
  // The circle stands on the first line of its note.
  onTop: { alignItems: "flex-start" },
  stacked: { gap: Spacing.two },
  check: {
    minHeight: CHECK_SIZE,
    justifyContent: "center",
    // On Android the disc of a done task is smaller than the circle, and the touch area
    // is measured from this box: it is as wide as high in both states. On iPhone the
    // circle follows the text, also below its default size, and the note follows the circle.
    ...Platform.select({
      android: { minWidth: CHECK_SIZE, alignItems: "center" },
    }),
  },
  // Over its note, the touch area of the circle is not as wide as the card.
  checkOver: { alignSelf: "flex-start" },
  disc: {
    width: CHECK_DISC,
    height: CHECK_DISC,
    borderRadius: CHECK_DISC / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  // The whole row but its circle, whose touch area ends halfway to the note.
  openNote: {
    ...StyleSheet.absoluteFill,
    start: PlainRowTextStart - Spacing.twoHalf,
  },
  input: {
    padding: 0,
    paddingTop: Platform.OS === "ios" ? Spacing.half : 0,
    ...TypeRamp.body.style,
  },
  accountNotice: {
    marginStart: CHECK_SIZE + ListGeometry.leadingGap - Spacing.one,
  },
  checkedText: { textDecorationLine: "line-through" },
  // The padding of the row is in the control, so all of the row takes the touch.
  addRow: {
    minHeight: MinTouchTarget,
    alignItems: "flex-start",
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    paddingVertical: ListGeometry.ios.rowPaddingVertical,
  },
  pressed: { opacity: StateOpacity.pressed },
  flex: { flex: 1 },
})
