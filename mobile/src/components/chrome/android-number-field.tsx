import {
  Icon as MaterialIcon,
  IconButton,
  OutlinedTextField,
  type TextFieldRef,
  useNativeState,
} from "@expo/ui/jetpack-compose"
import { semantics, testID, width } from "@expo/ui/jetpack-compose/modifiers"
import { useEffect, useRef } from "react"
import { AccessibilityInfo, useWindowDimensions } from "react-native"

import { SeededComposeHost } from "@/components/chrome/compose-host"
import {
  materialSymbolSource,
  type NativeMaterialSymbol,
} from "@/components/chrome/native-icons"
import { TypeRamp, useTheme } from "@/theme"

export type AndroidNumberFieldProps = {
  /** The name of the number, read before it: "Number of times". */
  label: string
  value: number
  /** Always gets a whole number between `min` and `max`. */
  onChange: (value: number) => void
  min: number
  max: number
  /** The number with what it counts, "10 times". Shown while nobody types. */
  format?: ((value: number) => string) | undefined
  decreaseLabel: string
  increaseLabel: string
  testID: string
}

const MAX_DIGITS = 6
const ICON_SIZE = 20

// Two targets of 48 dp, with the 4 dp that Material keeps beside each.
const BUTTONS_WIDTH = 2 * (48 + 4)
const CHARACTER_WIDTH = 9
const CARET_ROOM = 20

/**
 * Android only: a small whole number, typed, or changed one by one with the buttons on
 * its sides. Material has no such control: this is its outlined text field, with an
 * icon button in each of its two icon slots. An iPhone has the Stepper of the system.
 *
 * It follows the number field of the website. Over `max`, the number becomes `max`. A
 * field that is empty or under `min` waits, and shows the last number again when the
 * student leaves it: `onChange` never gets a number out of its limits.
 */
export function AndroidNumberField(props: AndroidNumberFieldProps) {
  return (
    <SeededComposeHost matchContents>
      <AndroidNumberFieldContent {...props} />
    </SeededComposeHost>
  )
}

/** The same field inside a Compose view that is already there, such as a dialog. */
export function AndroidNumberFieldContent({
  label,
  value,
  onChange,
  min,
  max,
  format = String,
  decreaseLabel,
  increaseLabel,
  testID: fieldTestID,
}: AndroidNumberFieldProps) {
  const theme = useTheme()
  const { fontScale } = useWindowDimensions()
  const shown = format(value)
  const text = useNativeState(shown)
  const field = useRef<TextFieldRef>(null)
  const isFocused = useRef(false)
  // The last number that this field and its owner agree on. A second digit can come
  // before the owner gave the first one back.
  const known = useRef(value)

  useEffect(() => {
    if (!isFocused.current) text.set(shown)
    else if (value !== known.current) void field.current?.setText(String(value))
    known.current = value
  }, [shown, text, value])

  const change = (next: number) => {
    if (next === known.current) return
    known.current = next
    onChange(next)
  }

  const type = (typed: string) => {
    const digits = typed.replace(/\D/g, "").slice(0, MAX_DIGITS)
    const number = Math.min(max, Number(digits))
    const isDraft = digits === "" || number < min
    const kept = isDraft ? digits : String(number)
    if (kept !== typed) text.set(kept)
    if (!isDraft) change(number)
  }

  const step = (by: -1 | 1) => {
    const next = Math.min(max, Math.max(min, known.current + by))
    // Unlike a new `text`, this puts the caret after the number, for the next key.
    if (isFocused.current) void field.current?.setText(String(next))
    if (next === known.current) return
    change(next)
    // The focus of the screen reader is on the button, which says its own name only.
    AccessibilityInfo.announceForAccessibility(format(next))
  }

  const onFocusChanged = (focused: boolean) => {
    isFocused.current = focused
    const number = String(known.current)
    text.set(focused ? number : format(known.current))
    // The next digit takes the place of the number. Compose keeps drawing a selection in
    // a field without focus, so it goes away with the focus.
    void field.current?.setSelection(0, focused ? number.length : 0)
  }

  const { fontSize = 16, letterSpacing = 0 } = TypeRamp.body.style
  const textWidth = CARET_ROOM + CHARACTER_WIDTH * format(max).length
  return (
    <OutlinedTextField
      ref={field}
      value={text}
      singleLine
      textStyle={{ textAlign: "center", fontSize, letterSpacing }}
      colors={{
        unfocusedIndicatorColor: theme.outline,
        // The brand pink around a field looks like an error.
        focusedIndicatorColor: theme.text,
        // Left alone, Material draws these in tints of its own, a warm black and a brown.
        unfocusedTextColor: theme.text,
        focusedTextColor: theme.text,
        cursorColor: theme.primary,
      }}
      // The highlight follows the handle, lighter.
      textSelectionColors={{ handleColor: theme.primary }}
      keyboardOptions={{ keyboardType: "number", imeAction: "done" }}
      keyboardActions={{ onDone: () => void field.current?.blur() }}
      onValueChange={type}
      onFocusChanged={onFocusChanged}
      modifiers={[
        width(BUTTONS_WIDTH + textWidth * fontScale),
        testID(fieldTestID),
        // The name only. The value is the text of the field, also while it is empty.
        semantics({ contentDescription: label }),
      ]}
    >
      <OutlinedTextField.LeadingIcon>
        <StepButton
          symbol="remove"
          label={decreaseLabel}
          disabled={value <= min}
          onPress={() => step(-1)}
          testID={`${fieldTestID}-decrease`}
        />
      </OutlinedTextField.LeadingIcon>
      <OutlinedTextField.TrailingIcon>
        <StepButton
          symbol="add"
          label={increaseLabel}
          disabled={value >= max}
          onPress={() => step(1)}
          testID={`${fieldTestID}-increase`}
        />
      </OutlinedTextField.TrailingIcon>
    </OutlinedTextField>
  )
}

function StepButton({
  symbol,
  label,
  disabled,
  onPress,
  testID: buttonTestID,
}: {
  symbol: NativeMaterialSymbol
  label: string
  disabled: boolean
  onPress: () => void
  testID: string
}) {
  const theme = useTheme()
  return (
    <IconButton
      enabled={!disabled}
      onClick={onPress}
      colors={{ contentColor: theme.textSecondary }}
      modifiers={[testID(buttonTestID)]}
    >
      <MaterialIcon
        source={materialSymbolSource(symbol)}
        contentDescription={label}
        size={ICON_SIZE}
      />
    </IconButton>
  )
}
