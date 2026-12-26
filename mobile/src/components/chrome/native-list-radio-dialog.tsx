import {
  AlertDialog,
  Box,
  Column,
  HorizontalDivider,
  Icon as MaterialIcon,
  RadioButton,
  Row,
  Text as MaterialText,
  TextButton,
  useMaterialColors,
} from "@expo/ui/jetpack-compose"
import {
  align,
  background,
  clickable,
  clip,
  defaultMinSize,
  fillMaxWidth,
  imePadding,
  onSizeChanged,
  padding,
  selectable,
  selectableGroup,
  Shapes,
  testID,
  verticalScroll,
  weight,
} from "@expo/ui/jetpack-compose/modifiers"
import { type ReactNode, useLayoutEffect, useRef, useState } from "react"
import { Platform, useWindowDimensions } from "react-native"

import { useDialogColorRoles } from "@/components/chrome/compose-app-colors"
import {
  SeededComposeHost,
  useResolvedScheme,
} from "@/components/chrome/compose-host"
import { composeOuterMargin } from "@/components/chrome/compose-outer-margin"
import { composeSemantics } from "@/components/chrome/compose-semantics"
import { materialSymbolSource } from "@/components/chrome/native-icons"
import { useAssertOutsideNativeList } from "@/components/chrome/native-list-context"
import { joinRowName } from "@/design/list/row-name"
import {
  ChevronMaxFontScale,
  Colors,
  isAccessibilityTextSize,
  useIsAccessibilityTextSize,
} from "@/theme"

/** Small lines under an answer. What is `strong` closes its line, in bold. */
export type NativeListRadioDialogHint = {
  text: string
  strong?: string | undefined
  isError?: boolean | undefined
}

type NativeListRadioDialogOption<Value extends string> = {
  label: string
  value: Value
  hint?: readonly NativeListRadioDialogHint[] | undefined
  /** A few quiet words at the end of the line, or under it when there is no room. */
  detail?: string | undefined
  /**
   * What the answer needs, such as a number: Compose content that shows under its label
   * while it is picked, above the small lines.
   */
  content?: ReactNode
}

/** A last line that opens a page, where the student makes an answer of their own. */
type NativeListRadioDialogMore = {
  label: string
  /** What was made there, while it is the picked answer. */
  detail?: string | undefined
  isSelected: boolean
  onPress: () => void
}

type NativeListRadioDialogProps<Value extends string> = {
  visible: boolean
  title: string
  cancelLabel: string
  value: Value
  /** Without any, the dialog only asks to confirm. */
  options: readonly NativeListRadioDialogOption<Value>[]
  testID: string
  /** What the student must read before the answers. */
  notice?: string | undefined
  /** Under a divider, after the answers. */
  more?: NativeListRadioDialogMore | undefined
  /** What comes with the answer, under them all. */
  notes?: readonly string[] | undefined
  /**
   * With a confirm label the dialog is a confirmation dialog (M3): a tap only
   * moves the selection, and the confirm button commits it. Without one, a
   * tap selects and closes (the simple-dialog pattern for settings).
   */
  confirmLabel?: string | undefined
  /** The answer deletes something. */
  isDestructive?: boolean | undefined
  isConfirmDisabled?: boolean | undefined
  /** A tap before the confirmation. `value` is then the one that is picked. */
  onPick?: ((value: Value) => void) | undefined
  onSelect: (value: Value) => void
  onDismiss: () => void
}

const EDGE_MARGIN = 24
// The largest text and a short window need the room.
const LARGE_TEXT_EDGE_MARGIN = 12
const SHORT_WINDOW_EDGE_MARGIN = 8
const SHORT_WINDOW_TITLE_GAP = 8
// Under this height of the window (Material's "compact"), a title that stays in place
// can leave no room for the answers. The largest text needs more.
const SHORT_WINDOW = 480
const LARGE_TEXT_SHORT_WINDOW = 600
const ROW_RADIUS = 16
const ROW_INSET = 8
const ROW_PADDING = 12
const LABEL_GAP = 12
const RADIO_SIZE = 24
const DETAIL_GAP = 12
const DIVIDER_GAP = 8
// The longest label and its detail on one line, "Toutes les 2 semaines" and "vendredi".
const LINE_WITH_DETAIL = 240
/** What a dialog leaves to that line: its margins, its padding, the row and its circle. */
const AROUND_LINE =
  2 * EDGE_MARGIN + 48 + 2 * ROW_INSET + RADIO_SIZE + LABEL_GAP

const TEXT_GAP = 16
const CONTENT_GAP = 8

const labelStyle = { typography: "bodyLarge", letterSpacing: 0 } as const
const textStyle = { typography: "bodyMedium", letterSpacing: 0 } as const
const strongStyle = { fontWeight: "bold" } as const

/**
 * Android: one choice among a few, in a dialog. Use it for a setting with a short
 * list, and for a question with several answers (then with `confirmLabel`). iPhone
 * takes a menu, a page or an alert of the system instead, and draws nothing here.
 *
 * The picked row stands on a tint, the same in every dialog, and the button that
 * cancels is grey, so that the answer is what one sees first. The answers scroll
 * between the title and the buttons, which stay in view with the largest text. In a
 * short window (a turned phone, two apps side by side) the title scrolls with them:
 * Material gives the answers only what the title and the buttons leave, down to zero.
 * It is smaller there, so that an answer shows under it before any scroll. A divider
 * under the answers says that they scroll, also when the last one in view is whole.
 */
export function NativeListRadioDialog<Value extends string>(
  props: NativeListRadioDialogProps<Value>,
) {
  useAssertOutsideNativeList("NativeListRadioDialog")
  const colorRoles = useDialogColorRoles()
  if (!props.visible || Platform.OS === "ios") return null
  return (
    <SeededComposeHost matchContents colorOverrides={colorRoles}>
      <RadioDialog {...props} />
    </SeededComposeHost>
  )
}

/** The room and the title for this window and this size of text. */
function useDialogLayout() {
  const { height, width, fontScale } = useWindowDimensions()
  const largeText = isAccessibilityTextSize(fontScale)
  const short = height < (largeText ? LARGE_TEXT_SHORT_WINDOW : SHORT_WINDOW)
  const shortTypography = largeText ? "titleSmall" : "titleMedium"
  return {
    short,
    hasRoomForDetail: width - AROUND_LINE >= LINE_WITH_DETAIL * fontScale,
    titleTypography: short ? shortTypography : "headlineSmall",
    margins: [
      largeText ? LARGE_TEXT_EDGE_MARGIN : EDGE_MARGIN,
      short ? SHORT_WINDOW_EDGE_MARGIN : EDGE_MARGIN,
    ],
  } as const
}

function RadioDialog<Value extends string>({
  title,
  cancelLabel,
  confirmLabel,
  value,
  options,
  more,
  testID: dialogTestID,
  notice,
  notes,
  isDestructive = false,
  isConfirmDisabled = false,
  onPick,
  onSelect,
  onDismiss,
}: NativeListRadioDialogProps<Value>) {
  const palette = useMaterialColors()
  const scheme = useResolvedScheme()
  const { short, hasRoomForDetail, titleTypography, margins } =
    useDialogLayout()
  // Mounted only while visible, so each opening starts from `value`.
  const [pending, setPending] = useState(value)
  const confirms = confirmLabel !== undefined
  const selected = confirms && !onPick ? pending : value
  // The last tap counts at once: the one on the button can come before the dialog is drawn
  // again, and would confirm the answer before it. What is drawn then takes over.
  const latest = useRef(selected)
  useLayoutEffect(() => {
    latest.current = selected
  })
  const pick = (picked: Value) => {
    if (!confirms) return onSelect(picked)
    latest.current = picked
    ;(onPick ?? setPending)(picked)
  }
  const hasContent = options.some(({ content }) => content !== undefined)
  const heading = (
    <MaterialText
      color={palette.onSurface}
      style={{ typography: titleTypography }}
      modifiers={[
        composeSemantics({ contentDescription: title, heading: true }),
        ...(short ? [padding(0, 0, 0, SHORT_WINDOW_TITLE_GAP)] : []),
      ]}
    >
      {title}
    </MaterialText>
  )
  return (
    <AlertDialog
      // Expo UI does not see a slot that comes or goes while the phone turns.
      key={short ? "short" : "tall"}
      // The default width of the platform leaves too little for the largest text.
      properties={{ usePlatformDefaultWidth: false }}
      modifiers={[
        testID(dialogTestID),
        composeOuterMargin(...margins),
        // A field in an answer opens the keyboard.
        ...(hasContent ? [imePadding()] : []),
      ]}
      onDismissRequest={onDismiss}
    >
      {short ? null : <AlertDialog.Title>{heading}</AlertDialog.Title>}
      <AlertDialog.Text>
        <ScrollingBody testID={`${dialogTestID}-options`}>
          {short ? heading : null}
          <DialogBody
            notice={notice}
            options={options}
            more={more}
            hasRoomForDetail={hasRoomForDetail}
            notes={notes}
            selected={selected}
            testID={dialogTestID}
            onPick={pick}
          />
        </ScrollingBody>
      </AlertDialog.Text>
      <AlertDialog.DismissButton>
        <TextButton
          onClick={onDismiss}
          colors={{ contentColor: palette.onSurfaceVariant }}
          modifiers={[testID(`${dialogTestID}-cancel`)]}
        >
          <MaterialText>{cancelLabel}</MaterialText>
        </TextButton>
      </AlertDialog.DismissButton>
      {confirms ? (
        <AlertDialog.ConfirmButton>
          <TextButton
            onClick={() => onSelect(latest.current)}
            enabled={!isConfirmDisabled}
            {...(isDestructive && {
              colors: { contentColor: Colors[scheme].destructiveAction },
            })}
            modifiers={[testID(`${dialogTestID}-confirm`)]}
          >
            <MaterialText>{confirmLabel}</MaterialText>
          </TextButton>
        </AlertDialog.ConfirmButton>
      ) : null}
    </AlertDialog>
  )
}

/** With a divider under what scrolls, when there is more than the room shows. */
function ScrollingBody({
  testID: bodyTestID,
  children,
}: {
  testID: string
  children: ReactNode
}) {
  const scheme = useResolvedScheme()
  const [room, setRoom] = useState(0)
  const [content, setContent] = useState(0)
  return (
    <Box>
      <Column
        modifiers={[
          testID(bodyTestID),
          fillMaxWidth(),
          onSizeChanged(({ height }) => setRoom(height)),
          verticalScroll(),
        ]}
      >
        <Column
          modifiers={[
            testID(`${bodyTestID}-content`),
            fillMaxWidth(),
            onSizeChanged(({ height }) => setContent(height)),
          ]}
        >
          {children}
        </Column>
      </Column>
      {/* Heights in dp of whole pixels: less than one apart is the same. */}
      {content - room >= 1 ? (
        <HorizontalDivider
          color={Colors[scheme].separator}
          modifiers={[testID(`${bodyTestID}-scroll`), align("bottomCenter")]}
        />
      ) : null}
    </Box>
  )
}

/** What scrolls: the notice, the answers, then what comes with them. */
function DialogBody<Value extends string>({
  notice,
  options,
  more,
  hasRoomForDetail,
  notes = [],
  selected,
  testID: bodyTestID,
  onPick,
}: Pick<
  NativeListRadioDialogProps<Value>,
  "notice" | "options" | "more" | "notes" | "testID"
> & {
  hasRoomForDetail: boolean
  selected: Value
  onPick: (value: Value) => void
}) {
  const palette = useMaterialColors()
  return (
    <>
      {notice === undefined ? null : (
        <MaterialText
          color={palette.onSurface}
          style={textStyle}
          modifiers={[
            testID(`${bodyTestID}-notice`),
            padding(0, 0, 0, TEXT_GAP),
          ]}
        >
          {notice}
        </MaterialText>
      )}
      <Column modifiers={[fillMaxWidth(), selectableGroup()]}>
        {options.map((option) => (
          <RadioRow
            key={option.value}
            label={option.label}
            hint={option.hint}
            detail={option.detail}
            content={option.content}
            hasRoomForDetail={hasRoomForDetail}
            selected={option.value === selected}
            testID={`${bodyTestID}-${option.value}`}
            onSelect={() => onPick(option.value)}
          />
        ))}
      </Column>
      {more ? <MoreLine {...more} testID={`${bodyTestID}-more`} /> : null}
      {notes.map((note, index) => (
        <MaterialText
          key={note}
          color={palette.onSurface}
          style={textStyle}
          modifiers={
            index === 0 && options.length === 0
              ? []
              : [padding(0, TEXT_GAP, 0, 0)]
          }
        >
          {note}
        </MaterialText>
      ))}
    </>
  )
}

/** No circle: a tap opens a page, and picks nothing by itself. */
function MoreLine({
  label,
  detail,
  isSelected,
  testID: lineTestID,
  onPress,
}: NativeListRadioDialogMore & { testID: string }) {
  const palette = useMaterialColors()
  const scheme = useResolvedScheme()
  const { fontScale } = useWindowDimensions()
  return (
    <Column modifiers={[padding(0, DIVIDER_GAP, 0, 0)]}>
      <HorizontalDivider color={Colors[scheme].separator} />
      <Column modifiers={[padding(0, DIVIDER_GAP, 0, 0)]}>
        <Row
          verticalAlignment="center"
          modifiers={[
            fillMaxWidth(),
            clip(Shapes.RoundedCorner(ROW_RADIUS)),
            ...(isSelected ? [background(palette.secondaryContainer)] : []),
            testID(lineTestID),
            // TalkBack says "selected" for one of the two only.
            isSelected ? selectable(true, onPress) : clickable(onPress),
            // Inside the others, which it would clear.
            composeSemantics({
              contentDescription: joinRowName([label, detail]),
              role: "button",
            }),
            // Its words line up with those of the answers.
            padding(
              ROW_INSET + RADIO_SIZE + LABEL_GAP,
              ROW_PADDING,
              ROW_INSET,
              ROW_PADDING,
            ),
          ]}
        >
          <Column
            verticalArrangement="center"
            modifiers={[weight(1), defaultMinSize({ minHeight: RADIO_SIZE })]}
          >
            <MaterialText color={palette.onSurface} style={labelStyle}>
              {label}
            </MaterialText>
            {detail === undefined ? null : (
              <HintLines lines={[{ text: detail }]} />
            )}
          </Column>
          <MaterialIcon
            source={materialSymbolSource("chevron_right")}
            tint={palette.onSurfaceVariant}
            size={RADIO_SIZE * Math.min(fontScale, ChevronMaxFontScale)}
          />
        </Row>
      </Column>
    </Column>
  )
}

type RadioRowProps = {
  label: string
  hint?: readonly NativeListRadioDialogHint[] | undefined
  detail: string | undefined
  hasRoomForDetail: boolean
  selected: boolean
  testID: string
  onSelect: () => void
}

/** An answer, with what it needs under it while it is picked. */
function RadioRow({
  content,
  hint = [],
  ...row
}: RadioRowProps & { content: ReactNode }) {
  const palette = useMaterialColors()
  const tint = [
    clip(Shapes.RoundedCorner(ROW_RADIUS)),
    ...(row.selected ? [background(palette.secondaryContainer)] : []),
  ]
  if (content === undefined)
    return <RadioLine {...row} hint={hint} box={tint} />
  // A field cannot stand inside the line: the whole line is one button.
  return (
    <Column modifiers={[fillMaxWidth(), ...tint]}>
      <RadioLine {...row} />
      {row.selected ? <RadioContent hint={hint}>{content}</RadioContent> : null}
    </Column>
  )
}

function RadioContent({
  hint,
  children,
}: {
  hint: readonly NativeListRadioDialogHint[]
  children: ReactNode
}) {
  // Under the label, or on the whole row when the largest text needs it.
  const isLarge = useIsAccessibilityTextSize()
  const start = isLarge ? ROW_INSET : ROW_INSET + RADIO_SIZE + LABEL_GAP
  return (
    <Column modifiers={[padding(start, 0, ROW_INSET, ROW_PADDING)]}>
      {children}
      {hint.length > 0 ? (
        <Column modifiers={[padding(0, CONTENT_GAP, 0, 0)]}>
          <HintLines lines={hint} />
        </Column>
      ) : null}
    </Column>
  )
}

function HintLines({ lines }: { lines: readonly NativeListRadioDialogHint[] }) {
  const palette = useMaterialColors()
  return lines.map(({ text, strong, isError = false }) => (
    <MaterialText
      key={text}
      color={isError ? palette.error : palette.onSurfaceVariant}
      style={textStyle}
    >
      {text}
      {strong === undefined ? null : (
        <MaterialText
          color={isError ? palette.error : palette.onSurface}
          style={strongStyle}
        >
          {strong}
        </MaterialText>
      )}
    </MaterialText>
  ))
}

/** The whole line is the target: 24 dp of text or circle, and 12 above and under. */
function RadioLine({
  label,
  hint = [],
  detail,
  hasRoomForDetail,
  selected,
  testID: rowTestID,
  onSelect,
  box = [],
}: RadioRowProps & { box?: ReturnType<typeof clip>[] }) {
  const palette = useMaterialColors()
  const lines =
    detail === undefined || hasRoomForDetail
      ? hint
      : [{ text: detail }, ...hint]
  return (
    <Row
      verticalAlignment="top"
      modifiers={[
        fillMaxWidth(),
        ...box,
        selectable(selected, onSelect, "radioButton"),
        testID(rowTestID),
        padding(ROW_INSET, ROW_PADDING, ROW_INSET, ROW_PADDING),
      ]}
    >
      <Box contentAlignment="center">
        {/* An empty line as high as the first line of the label, at every size of
            the text: the circle is centered on it, however long the label is. */}
        <MaterialText style={labelStyle}>{""}</MaterialText>
        <RadioButton selected={selected} />
      </Box>
      <Box
        contentAlignment="centerStart"
        modifiers={[
          weight(1),
          padding(LABEL_GAP, 0, 0, 0),
          defaultMinSize({ minHeight: RADIO_SIZE }),
        ]}
      >
        <Column>
          <MaterialText color={palette.onSurface} style={labelStyle}>
            {label}
          </MaterialText>
          <HintLines lines={lines} />
        </Column>
      </Box>
      {detail === undefined || !hasRoomForDetail ? null : (
        <Box
          contentAlignment="center"
          modifiers={[padding(DETAIL_GAP, 0, ROW_INSET, 0)]}
        >
          <MaterialText style={labelStyle}>{""}</MaterialText>
          <MaterialText color={palette.onSurfaceVariant} style={textStyle}>
            {detail}
          </MaterialText>
        </Box>
      )}
    </Row>
  )
}
