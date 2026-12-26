import {
  AlertDialog,
  OutlinedTextField,
  Text as MaterialText,
  TextButton,
  useNativeState as useComposeNativeState,
} from "@expo/ui/jetpack-compose"
import {
  fillMaxWidth,
  imePadding,
  testID,
} from "@expo/ui/jetpack-compose/modifiers"
import {
  Form,
  Host as SwiftHost,
  Section,
  Stepper as SwiftStepper,
  Text as SwiftText,
  TextField as SwiftTextField,
  useNativeState as useSwiftNativeState,
} from "@expo/ui/swift-ui"
import {
  accessibilityIdentifier,
  accessibilityLabel,
  keyboardType,
  onSubmit,
  submitLabel,
  tint,
} from "@expo/ui/swift-ui/modifiers"
import { useState } from "react"
import { Platform, StyleSheet } from "react-native"

import {
  useDialogColorRoles,
  useOutlinedFieldColors,
} from "@/components/chrome/compose-app-colors"
import {
  SeededComposeHost,
  useResolvedScheme,
} from "@/components/chrome/compose-host"
import { useTheme } from "@/theme"

import { NativeErrorNotice } from "./native-error-notice"
import { useAssertOutsideNativeList } from "./native-list-context"
import { SheetHeader } from "./sheet-header"

// iOS: the editor is the content of a form-sheet route. Cancel (`xmark`) and
// Done (prominent `checkmark`) live in the sheet's navigation bar through
// <SheetHeader>, never as list rows; the Form holds only the number field and,
// when a `range` is given, a SwiftUI Stepper that nudges the same value.
// Android: an M3 AlertDialog over the calling page, so opening it inline never
// flashes a blank screen.

export type NativeListNumericEditorIds = {
  container: string
  field: string
  cancel: string
  submit: string
  message: string
}

export type NativeListNumericEditorRange = {
  min: number
  max: number
  /** The Stepper's visible label for a value, e.g. "12 days". */
  format: (value: number) => string
}

export type NativeListNumericEditorProps = {
  title: string
  label: string
  initialValue: string
  cancelLabel: string
  submitLabel: string
  validationMessage?: string | undefined
  ids: NativeListNumericEditorIds
  range?: NativeListNumericEditorRange | undefined
  onCancel: () => void
  onSubmit: (value: string) => void
}

function clampToRange(
  draft: string,
  range: NativeListNumericEditorRange,
  fallback: number,
): number {
  if (!/^\d+$/.test(draft.trim())) return fallback
  return Math.min(range.max, Math.max(range.min, Number(draft.trim())))
}

function IosNumericEditor(props: NativeListNumericEditorProps) {
  const buffer = useSwiftNativeState(props.initialValue)
  const colorScheme = useResolvedScheme()
  const theme = useTheme()
  const { range } = props
  const [stepped, setStepped] = useState(() =>
    range ? clampToRange(props.initialValue, range, range.min) : 0,
  )
  const submit = () => props.onSubmit(buffer.get())
  return (
    <>
      <SheetHeader
        cancel={{ label: props.cancelLabel, onPress: props.onCancel }}
        save={{ label: props.submitLabel, onPress: submit }}
        testID={props.ids.container}
      />
      <SwiftHost
        colorScheme={colorScheme}
        useViewportSizeMeasurement
        style={styles.fill}
      >
        <Form modifiers={[tint(theme.primary)]}>
          <Section>
            <SwiftTextField
              text={buffer}
              autoFocus
              onTextChange={(text) => {
                if (range) setStepped((v) => clampToRange(text, range, v))
              }}
              modifiers={[
                accessibilityIdentifier(props.ids.field),
                accessibilityLabel(props.label),
                keyboardType("numeric"),
                submitLabel("done"),
                onSubmit(submit),
              ]}
            >
              <SwiftTextField.Placeholder>
                <SwiftText>{props.label}</SwiftText>
              </SwiftTextField.Placeholder>
            </SwiftTextField>
            {range ? (
              <SwiftStepper
                label={range.format(stepped)}
                value={stepped}
                min={range.min}
                max={range.max}
                step={1}
                onValueChange={(next) => {
                  setStepped(next)
                  buffer.set(String(next))
                }}
                modifiers={[
                  accessibilityIdentifier(`${props.ids.field}-stepper`),
                ]}
              />
            ) : null}
            {props.validationMessage ? (
              <NativeErrorNotice
                message={props.validationMessage}
                testID={props.ids.message}
              />
            ) : null}
          </Section>
        </Form>
      </SwiftHost>
    </>
  )
}

function AndroidNumericEditor(props: NativeListNumericEditorProps) {
  const buffer = useComposeNativeState(props.initialValue)
  const colorRoles = useDialogColorRoles()
  const fieldColors = useOutlinedFieldColors()
  return (
    <SeededComposeHost matchContents colorOverrides={colorRoles}>
      <AlertDialog
        modifiers={[testID(props.ids.container), imePadding()]}
        properties={{
          dismissOnBackPress: true,
          dismissOnClickOutside: false,
        }}
        onDismissRequest={props.onCancel}
      >
        <AlertDialog.Title>
          <MaterialText>{props.title}</MaterialText>
        </AlertDialog.Title>
        <AlertDialog.Text>
          <OutlinedTextField
            {...fieldColors}
            value={buffer}
            autoFocus
            singleLine
            isError={Boolean(props.validationMessage)}
            keyboardOptions={{ keyboardType: "number", imeAction: "done" }}
            keyboardActions={{ onDone: () => props.onSubmit(buffer.get()) }}
            modifiers={[testID(props.ids.field), fillMaxWidth()]}
          >
            <OutlinedTextField.Label>
              <MaterialText>{props.label}</MaterialText>
            </OutlinedTextField.Label>
            {props.validationMessage ? (
              <OutlinedTextField.SupportingText>
                <NativeErrorNotice
                  message={props.validationMessage}
                  testID={props.ids.message}
                />
              </OutlinedTextField.SupportingText>
            ) : null}
          </OutlinedTextField>
        </AlertDialog.Text>
        <AlertDialog.DismissButton>
          <TextButton
            onClick={props.onCancel}
            colors={{ contentColor: colorRoles.onSurfaceVariant }}
            modifiers={[testID(props.ids.cancel)]}
          >
            <MaterialText>{props.cancelLabel}</MaterialText>
          </TextButton>
        </AlertDialog.DismissButton>
        <AlertDialog.ConfirmButton>
          <TextButton
            onClick={() => props.onSubmit(buffer.get())}
            modifiers={[testID(props.ids.submit)]}
          >
            <MaterialText>{props.submitLabel}</MaterialText>
          </TextButton>
        </AlertDialog.ConfirmButton>
      </AlertDialog>
    </SeededComposeHost>
  )
}

export function NativeListNumericEditor(props: NativeListNumericEditorProps) {
  useAssertOutsideNativeList("NativeListNumericEditor")
  return Platform.OS === "ios" ? (
    <IosNumericEditor {...props} />
  ) : (
    <AndroidNumericEditor {...props} />
  )
}

const styles = StyleSheet.create({ fill: { flex: 1 } })
