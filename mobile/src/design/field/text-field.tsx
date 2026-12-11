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
import { type FieldVariant, useFieldBoxStyle } from "@/design/field/field-box"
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
  testID?: string
  style?: StyleProp<TextFieldLayoutStyle>
  ref?: Ref<TextFieldRef>
}

const MULTILINE_MIN_LINES = 4

const derived = (testID: string | undefined, suffix: string) =>
  testID === undefined ? undefined : `${testID}-${suffix}`

type FieldChromeProps = {
  label: string
  labelNativeID?: string
  helper?: string | undefined
  error?: string | null | undefined
  disabled?: boolean
  variant?: FieldVariant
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
      <View collapsable={false} style={dimmed}>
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
  const { fontScale } = useWindowDimensions()
  const [focused, setFocused] = useState(false)
  const ios = Platform.OS === "ios"
  const box = useFieldBoxStyle({ focused, error: Boolean(error) }, variant)
  const grouped = variant === "grouped"
  const body = TypeRamp.body.style
  const lineHeight = body.lineHeight ?? 0

  return (
    <FieldChrome
      label={label}
      labelNativeID={labelNativeID}
      helper={helper}
      error={error}
      disabled={disabled}
      variant={variant}
      testID={testID}
      style={style}
    >
      <View testID={derived(testID, "field")} style={box.style}>
        <TextInput
          {...inputProps}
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
            fontSize: body.fontSize,
            paddingHorizontal: box.inset.horizontal - box.borderWidth,
            paddingVertical: box.inset.vertical - box.borderWidth,
            // A grouped single-line input leaves the row height to its
            // ListCell (44pt iOS / 48dp Android); a second min height on top
            // of the cell's padding would double the row.
            minHeight: multiline
              ? MULTILINE_MIN_LINES * lineHeight * fontScale +
                2 * box.inset.vertical
              : grouped
                ? undefined
                : MinTouchTarget,
            ...(multiline ? { lineHeight } : null),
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
