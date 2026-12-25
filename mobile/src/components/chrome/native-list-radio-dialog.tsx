import {
  AlertDialog,
  Box,
  Column,
  type Host as ComposeHost,
  RadioButton,
  Row,
  Text as MaterialText,
  TextButton,
  useMaterialColors,
} from "@expo/ui/jetpack-compose"
import {
  background,
  clip,
  defaultMinSize,
  fillMaxWidth,
  padding,
  selectable,
  selectableGroup,
  Shapes,
  testID,
  verticalScroll,
  weight,
} from "@expo/ui/jetpack-compose/modifiers"
import { type ComponentProps, useState } from "react"
import { Platform, useWindowDimensions } from "react-native"

import {
  SeededComposeHost,
  useResolvedScheme,
} from "@/components/chrome/compose-host"
import { composeOuterMargin } from "@/components/chrome/compose-outer-margin"
import { composeSemantics } from "@/components/chrome/compose-semantics"
import { useAssertOutsideNativeList } from "@/components/chrome/native-list-context"
import { Colors, isAccessibilityTextSize } from "@/theme"
import { composite } from "@/theme/contrast"

type NativeListRadioDialogOption<Value extends string> = {
  label: string
  value: Value
}

type NativeListRadioDialogProps<Value extends string> = {
  visible: boolean
  title: string
  cancelLabel: string
  value: Value
  options: readonly NativeListRadioDialogOption<Value>[]
  testID: string
  /**
   * With a confirm label the dialog is a confirmation dialog (M3): a tap only
   * moves the selection, and the confirm button commits it. Without one, a
   * tap selects and closes (the simple-dialog pattern for settings).
   */
  confirmLabel?: string | undefined
  onSelect: (value: Value) => void
  onDismiss: () => void
}

type ColorRoles = NonNullable<
  ComponentProps<typeof ComposeHost>["colorOverrides"]
>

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

const labelStyle = { typography: "bodyLarge", letterSpacing: 0 } as const

/**
 * The tokens of the app in the roles that this dialog draws. The palette grown from
 * the brand color makes the whole dialog pink, where a tint behind one row is lost.
 */
function colorRolesOf(scheme: "light" | "dark"): ColorRoles {
  const theme = Colors[scheme]
  const ground = scheme === "light" ? theme.background : theme.backgroundElement
  return {
    primary: theme.actionText,
    onSurface: theme.text,
    onSurfaceVariant: theme.textSecondary,
    surfaceContainerHigh: ground,
    secondaryContainer: composite(theme.primarySoft, ground) as `#${string}`,
  }
}

const colorRoles = { light: colorRolesOf("light"), dark: colorRolesOf("dark") }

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
 * It is smaller there, so that an answer shows under it before any scroll.
 */
export function NativeListRadioDialog<Value extends string>(
  props: NativeListRadioDialogProps<Value>,
) {
  useAssertOutsideNativeList("NativeListRadioDialog")
  const scheme = useResolvedScheme()
  if (!props.visible || Platform.OS === "ios") return null
  return (
    <SeededComposeHost matchContents colorOverrides={colorRoles[scheme]}>
      <RadioDialog {...props} />
    </SeededComposeHost>
  )
}

function RadioDialog<Value extends string>({
  title,
  cancelLabel,
  confirmLabel,
  value,
  options,
  testID: dialogTestID,
  onSelect,
  onDismiss,
}: NativeListRadioDialogProps<Value>) {
  const palette = useMaterialColors()
  const { height, fontScale } = useWindowDimensions()
  const largeText = isAccessibilityTextSize(fontScale)
  const short = height < (largeText ? LARGE_TEXT_SHORT_WINDOW : SHORT_WINDOW)
  // Mounted only while visible, so each opening starts from `value`.
  const [pending, setPending] = useState(value)
  const confirms = confirmLabel !== undefined
  const selected = confirms ? pending : value
  const pick = confirms ? setPending : onSelect
  const shortTypography = largeText ? "titleSmall" : "titleMedium"
  const titleTypography = short ? shortTypography : "headlineSmall"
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
        composeOuterMargin(
          largeText ? LARGE_TEXT_EDGE_MARGIN : EDGE_MARGIN,
          short ? SHORT_WINDOW_EDGE_MARGIN : EDGE_MARGIN,
        ),
      ]}
      onDismissRequest={onDismiss}
    >
      {short ? null : <AlertDialog.Title>{heading}</AlertDialog.Title>}
      <AlertDialog.Text>
        <Column
          modifiers={[
            testID(`${dialogTestID}-options`),
            fillMaxWidth(),
            verticalScroll(),
          ]}
        >
          {short ? heading : null}
          <Column modifiers={[fillMaxWidth(), selectableGroup()]}>
            {options.map((option) => (
              <RadioRow
                key={option.value}
                label={option.label}
                selected={option.value === selected}
                testID={`${dialogTestID}-${option.value}`}
                onSelect={() => pick(option.value)}
              />
            ))}
          </Column>
        </Column>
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
            onClick={() => onSelect(pending)}
            modifiers={[testID(`${dialogTestID}-confirm`)]}
          >
            <MaterialText>{confirmLabel}</MaterialText>
          </TextButton>
        </AlertDialog.ConfirmButton>
      ) : null}
    </AlertDialog>
  )
}

/** The whole line is the target: 24 dp of text or circle, and 12 above and under. */
function RadioRow({
  label,
  selected,
  testID: rowTestID,
  onSelect,
}: {
  label: string
  selected: boolean
  testID: string
  onSelect: () => void
}) {
  const palette = useMaterialColors()
  return (
    <Row
      verticalAlignment="top"
      modifiers={[
        fillMaxWidth(),
        clip(Shapes.RoundedCorner(ROW_RADIUS)),
        ...(selected ? [background(palette.secondaryContainer)] : []),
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
        <MaterialText color={palette.onSurface} style={labelStyle}>
          {label}
        </MaterialText>
      </Box>
    </Row>
  )
}
