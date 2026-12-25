import ContentPasteRounded from "@mui/icons-material/ContentPasteRounded"
import Stack from "@mui/material/Stack"
import TextField from "@mui/material/TextField"
import { isSameLink } from "@timecalendar/client-core/import-recovery"
import { useRef, useState } from "react"
import { AppButton } from "@timecalendar/design/components"
import { useRecoveryTexts } from "./useRecoveryTexts"

const canReadClipboard = () =>
  typeof navigator !== "undefined" &&
  typeof (navigator.clipboard as Clipboard | undefined)?.readText === "function"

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
  const { paste, sameLink } = useRecoveryTexts()
  const field = useRef<HTMLInputElement>(null)
  const [link, setLink] = useState("")
  const [mistake, setMistake] = useState<string | null>(null)
  const readsClipboard = !link && canReadClipboard()

  const submit = (text: string) => {
    setLink(text)
    const problem = !text.trim()
      ? paste.empty
      : isSameLink(text, failedLink)
        ? sameLink
        : null
    setMistake(problem)
    if (problem) field.current?.focus()
    else onSubmit(text)
  }

  // A browser can refuse: the student then pastes in the field.
  const readClipboard = () =>
    navigator.clipboard.readText().then(submit, () => field.current?.focus())

  const problem = mistake ?? error
  return (
    <Stack
      component="form"
      noValidate
      direction="row"
      spacing={3}
      sx={{ width: "100%", alignItems: "flex-start" }}
      onSubmit={(event) => {
        event.preventDefault()
        if (readsClipboard) void readClipboard()
        else submit(link)
      }}
    >
      <TextField
        inputRef={field}
        value={link}
        onChange={(event) => {
          setLink(event.target.value)
          setMistake(null)
        }}
        onPaste={(event) => {
          if (link) return
          event.preventDefault()
          submit(event.clipboardData.getData("text"))
        }}
        disabled={pending}
        size="small"
        label={paste.label}
        placeholder="https://…"
        error={problem !== null && !pending}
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
      <AppButton
        type="submit"
        variant={isLater && !link ? "outlined" : "contained"}
        loading={pending}
        startIcon={readsClipboard ? <ContentPasteRounded /> : undefined}
        sx={{ flexShrink: 0 }}
      >
        {readsClipboard ? paste.button : paste.submit}
      </AppButton>
    </Stack>
  )
}
