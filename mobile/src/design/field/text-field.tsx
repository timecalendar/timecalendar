import {
  type ComponentRef,
  type ReactNode,
  type Ref,
  useId,
  useState,
} from "react"
import {
  Platform,
  type StyleProp,
  StyleSheet,
  TextInput,
  type TextInputProps,
  useWindowDimensions,
  View,
} from "react-native"

import type { ButtonLayoutStyle } from "@/design/button/button"
import {
  FieldInset,
  type FieldVariant,
  useFieldBoxStyle,
} from "@/design/field/field-box"
import { fieldErrorHint } from "@/design/field/field-error-hint"
import { FieldError } from "@/design/status/error-surfaces"
import { ThemedText } from "@/design/text/themed-text"
import {
  MinTouchTarget,
  Spacing,
  StateOpacity,
  TypeRamp,
  useTheme,
} from "@/theme"

export type TextFieldLayoutStyle = ButtonLayoutStyle

export type TextFieldSize = "body" | "title"

export type TextFieldRef = ComponentRef<typeof TextInput>

export type TextFieldProps = Omit<
  TextInputProps,
  | "style"
  | "editable"
  | "multiline"
  | "numberOfLines"
  | "placeholderTextColor"
  | "selectionColor"
  | "cursorColor"
  | "underlineColorAndroid"
  | "textAlignVertical"
  | "clearButtonMode"
  | "allowFontScaling"
  | "maxFontSizeMultiplier"
  | "blurOnSubmit"
  | "accessibilityLabelledBy"
  | "aria-label"
  | "aria-labelledby"
  | "accessibilityState"
  | "aria-disabled"
  | "accessibilityHint"
  | "aria-describedby"
> & {
  label: string
  helper?: string
  error?: string | null | undefined
  hint?: string
  disabled?: boolean
  multiline?: boolean
  // `grouped` drops the outlined box for a field placed in a ListCell: the
  // label sits above a borderless input and the cell's card is the box.
  variant?: FieldVariant
  // `title` writes the text as the title of what the form makes, as in the
  // calendar of the system. One field of a form takes it, the first.
  size?: TextFieldSize
  testID?: string
  style?: StyleProp<TextFieldLayoutStyle>
  ref?: Ref<TextFieldRef>
}

const MULTILINE_MIN_LINES = 4

// The system grows a title less than a body text: at the largest size of iPhone
// a title2 is 56pt for 22pt. A TextInput has no dynamicTypeRamp, so the same
// limit is set here. Android never goes over 2.
const TITLE_MAX_FONT_SCALE = 2.5

function useInputType(size: TextFieldSize) {
  const { fontScale } = useWindowDimensions()
  const {
    fontSize,
    lineHeight = 0,
    fontWeight,
    letterSpacing,
  } = TypeRamp[size === "title" ? "title2" : "body"].style
  if (size === "body") {
    return { style: { fontSize }, lineHeight, fontScale, limit: undefined }
  }
  return {
    style: {
      fontSize,
      fontWeight,
      ...(letterSpacing === undefined ? null : { letterSpacing }),
    },
    lineHeight,
    fontScale: Math.min(fontScale, TITLE_MAX_FONT_SCALE),
    limit: { maxFontSizeMultiplier: TITLE_MAX_FONT_SCALE },
  }
}

// Without its focus, Android shows the end of a text that is longer than its line. The
// name of an event is read from its start. With the focus, the caret is the system's.
const TEXT_START = { start: 0, end: 0 }

const startOfTitle = (size: TextFieldSize, focused: boolean) =>
  size === "title" && Platform.OS === "android" && !focused
    ? { selection: TEXT_START }
    : undefined

type InputHeight = {
  box: ReturnType<typeof useFieldBoxStyle>
  type: ReturnType<typeof useInputType>
  // The space of its row that a grouped line without a label takes for the tap: a
  // line of text is lower than a finger.
  reach: number
}

function lineHeightStyle({ box, reach }: InputHeight, grouped: boolean) {
  if (reach > 0) {
    return { paddingVertical: reach, minHeight: MinTouchTarget }
  }
  return {
    paddingVertical: box.inset.vertical - box.borderWidth,
    // Under a label, a grouped single-line input leaves the row height to its
    // ListCell: a second min height on top of the cell's padding would double the row.
    minHeight: grouped ? undefined : MinTouchTarget,
  }
}

const textAreaStyle = ({ box, type }: InputHeight) => ({
  paddingVertical: box.inset.vertical - box.borderWidth,
  minHeight:
    MULTILINE_MIN_LINES * type.lineHeight * type.fontScale +
    2 * box.inset.vertical,
  lineHeight: type.lineHeight,
})

const derived = (testID: string | undefined, suffix: string) =>
  testID === undefined ? undefined : `${testID}-${suffix}`

type FieldChromeProps = {
  label: string
  labelNativeID?: string
  helper?: string | undefined
  error?: string | null | undefined
  disabled?: boolean
  variant?: FieldVariant
  // How far the control reaches over the space of its row, above and below. The
  // field keeps its height, and nothing around it moves.
  reach?: number
  testID?: string | undefined
  style?: StyleProp<TextFieldLayoutStyle>
  children: ReactNode
}

// The error stays at full contrast: it still applies to a field the user
// cannot edit.

export function FieldChrome({
  label,
  labelNativeID,
  helper,
  error,
  disabled = false,
  variant = "boxed",
  reach = 0,
  testID,
  style,
  children,
}: FieldChromeProps) {
  const dimmed = disabled ? styles.disabled : undefined
  const grouped = variant === "grouped"
  return (
    <View
      style={StyleSheet.flatten([
        grouped ? styles.groupedRoot : styles.root,
        // Android gives a touch to a child only inside its parent, so the field
        // reaches out with its control.
        reach > 0 && { paddingVertical: reach, marginVertical: -reach },
        style,
      ])}
    >
      {label.trim().length > 0 ? (
        <ThemedText
          type={grouped ? "small" : "smallBold"}
          tone={grouped ? "secondary" : "primary"}
          nativeID={labelNativeID}
          testID={derived(testID, "label")}
          style={dimmed}
        >
          {label}
        </ThemedText>
      ) : null}
      {/* collapsable={false}: without it this wrapper is a style-less View
          that Fabric flattens away while enabled, and turning `disabled` on
          gives it opacity, which forces Fabric to create it natively and move
          the field box into it. On Android that flatten/unflatten move
          crashed the iCal Import tap (busy → disabled) with "addViewAt:
          failed to insert view … The specified child already has a parent".
          Keeping the wrapper native in both states makes the toggle a plain
          prop update with no re-parenting. */}
      <View
        collapsable={false}
        style={
          reach > 0
            ? StyleSheet.flatten([dimmed, { marginVertical: -reach }])
            : dimmed
        }
      >
        {children}
      </View>
      {helper ? (
        <ThemedText
          type="small"
          tone="secondary"
          style={dimmed}
          testID={derived(testID, "helper")}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {helper}
        </ThemedText>
      ) : null}
      {error ? (
        <FieldError
          message={error}
          {...(testID === undefined ? {} : { testID: `${testID}-error` })}
        />
      ) : null}
    </View>
  )
}

export function TextField({
  label,
  helper,
  error,
  hint,
  disabled = false,
  multiline = false,
  variant = "boxed",
  size = "body",
  testID,
  style,
  ref,
  accessibilityLabel = label,
  onFocus,
  onBlur,
  submitBehavior,
  ...inputProps
}: TextFieldProps) {
  const theme = useTheme()
  const labelNativeID = useId()
  const type = useInputType(size)
  const [focused, setFocused] = useState(false)
  const ios = Platform.OS === "ios"
  const box = useFieldBoxStyle({ focused, error: Boolean(error) }, variant)
  const grouped = variant === "grouped"
  const reach =
    grouped && !multiline && label.trim() === "" ? FieldInset.vertical : 0
  const height = { box, type, reach }

  return (
    <FieldChrome
      label={label}
      labelNativeID={labelNativeID}
      helper={helper}
      error={error}
      disabled={disabled}
      variant={variant}
      reach={reach}
      testID={testID}
      style={style}
    >
      <View testID={derived(testID, "field")} style={box.style}>
        <TextInput
          {...inputProps}
          {...type.limit}
          {...startOfTitle(size, focused)}
          ref={ref}
          testID={testID}
          accessibilityLabel={accessibilityLabel}
          accessibilityLabelledBy={ios ? undefined : labelNativeID}
          accessibilityHint={fieldErrorHint(error, helper, hint)}
          accessibilityState={{ disabled }}
          editable={!disabled}
          multiline={multiline}
          submitBehavior={submitBehavior ?? (multiline ? "newline" : undefined)}
          textAlignVertical={multiline ? "top" : "center"}
          clearButtonMode={ios && !multiline ? "while-editing" : "never"}
          placeholderTextColor={theme.textSecondary}
          selectionColor={theme.primary}
          cursorColor={theme.primary}
          underlineColorAndroid="transparent"
          onFocus={(event) => {
            setFocused(true)
            onFocus?.(event)
          }}
          onBlur={(event) => {
            setFocused(false)
            onBlur?.(event)
          }}
          style={{
            color: theme.text,
            ...type.style,
            paddingHorizontal: box.inset.horizontal - box.borderWidth,
            ...(multiline
              ? textAreaStyle(height)
              : lineHeightStyle(height, grouped)),
          }}
        />
      </View>
    </FieldChrome>
  )
}

const styles = StyleSheet.create({
  root: { gap: Spacing.two },
  groupedRoot: { gap: Spacing.half },
  disabled: { opacity: StateOpacity.disabled },
})
