import {
  AlertDialog,
  CircularProgressIndicator,
  Column,
  OutlinedTextField,
  Text,
  TextButton,
  useNativeState,
} from "@expo/ui/jetpack-compose"
import {
  fillMaxWidth,
  imePadding,
  testID,
} from "@expo/ui/jetpack-compose/modifiers"
import { StyleSheet } from "react-native"

import {
  useDialogColorRoles,
  useOutlinedFieldColors,
} from "@/components/chrome/compose-app-colors"
import { SeededComposeHost } from "@/components/chrome/compose-host"

import { NativeErrorNotice } from "./native-error-notice"
import type { NativeTextEntryDialogProps } from "./native-text-entry-dialog"

export function NativeTextEntryDialogAndroid({
  title,
  initialValue,
  label,
  placeholder,
  message,
  messageKind = "validation",
  inputKind = "text",
  cancelLabel,
  submitLabel,
  pending,
  submitDisabled,
  ids,
  onChange,
  onSubmit,
  onCancel,
}: NativeTextEntryDialogProps) {
  // `useNativeState` captures initialValue once and is the source of truth for
  // fast native edits. Compose updates it before onValueChange crosses to JS.
  const buffer = useNativeState(initialValue)
  const colorRoles = useDialogColorRoles()
  const fieldColors = useOutlinedFieldColors()
  const saveDisabled = pending || submitDisabled

  return (
    <SeededComposeHost
      colorOverrides={colorRoles}
      useViewportSizeMeasurement
      ignoreSafeAreaKeyboardInsets={false}
      modifiers={[testID("native-text-entry-dialog-android-host")]}
      style={styles.host}
    >
      <AlertDialog
        modifiers={[testID(ids.dialog)]}
        // Compose routes enabled hardware Back through onDismissRequest; the
        // disabled outside-click path therefore cannot silently cancel, and
        // Back is disabled while the mutation is in flight.
        properties={{
          dismissOnBackPress: !pending,
          dismissOnClickOutside: false,
          usePlatformDefaultWidth: true,
          decorFitsSystemWindows: true,
        }}
        onDismissRequest={onCancel}
      >
        <AlertDialog.Title>
          <Text>{title}</Text>
        </AlertDialog.Title>
        <AlertDialog.Text>
          <Column
            horizontalAlignment="start"
            verticalArrangement={{ spacedBy: 12 }}
            modifiers={[
              fillMaxWidth(),
              imePadding(),
              testID("native-text-entry-dialog-android-content"),
            ]}
          >
            <OutlinedTextField
              {...fieldColors}
              value={buffer}
              autoFocus
              enabled={!pending}
              singleLine
              keyboardOptions={
                inputKind === "code"
                  ? { capitalization: "none", autoCorrectEnabled: false }
                  : {}
              }
              isError={message !== null && messageKind === "validation"}
              onValueChange={onChange}
              modifiers={[fillMaxWidth(), testID(ids.input)]}
            >
              <OutlinedTextField.Label>
                <Text>{label}</Text>
              </OutlinedTextField.Label>
              <OutlinedTextField.Placeholder>
                <Text>{placeholder}</Text>
              </OutlinedTextField.Placeholder>
              {message === null || messageKind !== "validation" ? null : (
                <OutlinedTextField.SupportingText>
                  <NativeErrorNotice message={message} testID={ids.message} />
                </OutlinedTextField.SupportingText>
              )}
            </OutlinedTextField>
            {message !== null && messageKind === "operation" ? (
              <NativeErrorNotice message={message} testID={ids.message} />
            ) : null}
          </Column>
        </AlertDialog.Text>
        <AlertDialog.DismissButton>
          <TextButton
            onClick={onCancel}
            colors={{ contentColor: colorRoles.onSurfaceVariant }}
            modifiers={[testID(ids.cancel)]}
          >
            <Text>{cancelLabel}</Text>
          </TextButton>
        </AlertDialog.DismissButton>
        <AlertDialog.ConfirmButton>
          <TextButton
            enabled={!saveDisabled}
            onClick={() => onSubmit(buffer.get())}
            modifiers={[testID(ids.submit)]}
          >
            {pending ? (
              <CircularProgressIndicator
                modifiers={[
                  testID("native-text-entry-dialog-android-progress"),
                ]}
              />
            ) : null}
            <Text>{submitLabel}</Text>
          </TextButton>
        </AlertDialog.ConfirmButton>
      </AlertDialog>
    </SeededComposeHost>
  )
}

const styles = StyleSheet.create({
  host: { flex: 1 },
})
