import ContentPasteRounded from "@mui/icons-material/ContentPasteRounded"
import Stack from "@mui/material/Stack"
import TextField from "@mui/material/TextField"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  type ImportRecoveryTexts,
  isSameLink,
} from "@timecalendar/client-core/import-recovery"
import { useMemo } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { z } from "zod"
import { AppButton } from "@timecalendar/design/components"
import { useClipboardText } from "./useClipboardText"
import { useRecoveryTexts } from "./useRecoveryTexts"

const createSchema = (texts: ImportRecoveryTexts, failedLink: string) =>
  z.object({
    link: z
      .string()
      .trim()
      .min(1, texts.paste.empty)
      .refine((link) => !isSameLink(link, failedLink), texts.sameLink),
  })

/**
 * Where the new link goes. A paste starts the import: the name and the colour
 * are already known, so there is nothing else to fill in.
 */
export function NewLinkForm({
  failedLink,
  isLater,
  pending,
  error,
  onSubmit,
}: {
  failedLink: string
  /** Opening the page, or saying which one it is, comes before the paste. */
  isLater: boolean
  pending: boolean
  error: string | null
  onSubmit: (link: string) => void
}) {
  const texts = useRecoveryTexts()
  const { paste } = texts
  const schema = useMemo(
    () => createSchema(texts, failedLink),
    [texts, failedLink],
  )
  const { control, handleSubmit, setValue, setFocus } = useForm({
    resolver: zodResolver(schema),
    mode: "onSubmit",
    reValidateMode: "onSubmit",
    defaultValues: { link: "" },
  })
  const clipboard = useClipboardText()
  const isEmpty = !useWatch({ control, name: "link" })
  const readsClipboard = isEmpty && clipboard.canRead

  const submit = handleSubmit(({ link }) => onSubmit(link))
  const submitText = (text: string) => {
    setValue("link", text)
    void submit()
  }

  return (
    <Stack
      component="form"
      noValidate
      direction="row"
      spacing={3}
      sx={{ width: "100%", alignItems: "flex-start" }}
      onSubmit={(event) => {
        if (!readsClipboard) return void submit(event)
        event.preventDefault()
        // Refused by the browser: the student then pastes in the field.
        clipboard.read(submitText, () => setFocus("link"))
      }}
    >
      <Controller
        control={control}
        name="link"
        render={({ field, fieldState }) => {
          const problem = fieldState.error?.message ?? error
          return (
            <TextField
              {...field}
              inputRef={field.ref}
              onChange={(event) => {
                clipboard.forget()
                field.onChange(event)
              }}
              onPaste={(event) => {
                if (!isEmpty) return
                event.preventDefault()
                clipboard.forget()
                submitText(event.clipboardData.getData("text"))
              }}
              disabled={pending}
              size="small"
              label={paste.label}
              placeholder="https://…"
              error={Boolean(problem) && !pending}
              helperText={pending ? paste.pending : problem}
              slotProps={{
                htmlInput: {
                  inputMode: "url",
                  spellCheck: false,
                  autoCapitalize: "none",
                },
                formHelperText: { role: pending ? "status" : "alert" },
              }}
              sx={{ flex: 1, minWidth: 0 }}
            />
          )
        }}
      />
      <AppButton
        type="submit"
        variant={isLater && isEmpty ? "outlined" : "contained"}
        disabled={clipboard.reading}
        loading={pending}
        startIcon={readsClipboard ? <ContentPasteRounded /> : undefined}
        sx={{ flexShrink: 0 }}
      >
        {readsClipboard ? paste.button : paste.submit}
      </AppButton>
    </Stack>
  )
}
