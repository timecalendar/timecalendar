import { useRef } from "react"
import { StyleSheet, View } from "react-native"

import { Button, FieldError, TextField, type TextFieldRef } from "@/design"
import { useLinkField } from "@/features/calendar-sources/ui/use-link-field"
import { Spacing } from "@/theme"

import { useRecoveryTexts } from "./use-recovery-texts"

/**
 * Where the new link goes. The school and the name are already known, so there
 * is nothing else to fill in.
 */
export function NewLinkForm({
  failedLink,
  isLater,
  pending,
  onSubmit,
}: {
  failedLink: string
  /** Opening the page, or saying which one it is, comes before the paste. */
  isLater: boolean
  pending: boolean
  onSubmit: (link: string) => void
}) {
  const { paste } = useRecoveryTexts()
  const input = useRef<TextFieldRef>(null)
  const field = useLinkField({
    failedLink,
    onSubmit,
    onRefused: () => input.current?.focus(),
  })
  return (
    <>
      {field.error && !pending ? (
        <FieldError testID="repair-link-field-error" message={field.error} />
      ) : null}
      <View style={styles.row}>
        <TextField
          ref={input}
          testID="repair-link-input"
          label=""
          accessibilityLabel={paste.label}
          placeholder={paste.label}
          value={field.link}
          onChangeText={field.change}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          keyboardType="url"
          inputMode="url"
          textContentType="URL"
          returnKeyType="go"
          enablesReturnKeyAutomatically
          submitBehavior="submit"
          onSubmitEditing={field.submit}
          disabled={pending}
          style={styles.field}
        />
        <Button
          {...field.button}
          testID="repair-link-submit"
          variant={isLater && field.isEmpty ? "outlined" : "filled"}
          busy={pending || field.button.busy}
        />
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  // With very large text the button goes under the field.
  row: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.twoHalf },
  field: { flexGrow: 1, flexBasis: 120 },
})
