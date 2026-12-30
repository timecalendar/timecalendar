import "@/lib/zod-setup"
import ContentPasteRounded from "@mui/icons-material/ContentPasteRounded"
import Stack from "@mui/material/Stack"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  canSendAtOnce,
  type ImportRecoveryTexts,
  isSameLink,
} from "@timecalendar/client-core/import-recovery"
import { useMemo } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { z } from "zod"
import { AppButton } from "@timecalendar/design/components"
import { CalendarTextFieldUI } from "../CalendarTextFieldUI"
import type { ClipboardText } from "./useClipboardText"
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
  clipboard,
  onSubmit,
}: {
  failedLink: string
  /** Opening the page, or saying which one it is, comes before the paste. */
  isLater: boolean
  pending: boolean
  error: string | null
  clipboard: ClipboardText
  onSubmit: (link: string) => void
}) {
  const texts = useRecoveryTexts()
  const { paste } = texts
  const schema = useMemo(
    () => createSchema(texts, failedLink),
    [texts, failedLink],
  )
  const { control, handleSubmit, setValue, setFocus, setError, clearErrors } =
    useForm({
      resolver: zodResolver(schema),
      mode: "onSubmit",
      defaultValues: { link: "" },
    })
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
        clipboard.read(
          (text) =>
            !text.trim() || canSendAtOnce(text)
              ? submitText(text)
              : setError("link", { message: paste.notALink }),
          // Refused by the browser: the student then pastes in the field.
          () => setFocus("link"),
        )
      }}
    >
      <Controller
        control={control}
        name="link"
        render={({ field: { ref, ...field }, fieldState }) => {
          const problem = fieldState.error?.message ?? error
          return (
            <CalendarTextFieldUI
              {...field}
              inputRef={ref}
              onChange={(event) => {
                clipboard.forget()
                clearErrors("link")
                field.onChange(event)
              }}
              onPaste={(event) => {
                const text = event.clipboardData.getData("text")
                if (!isEmpty || !canSendAtOnce(text)) return
                event.preventDefault()
                clipboard.forget()
                submitText(text)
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
