import Button from "@mui/material/Button"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useState } from "react"
import { AppButton } from "@timecalendar/design/components"
import { type FailedImport, planOf } from "./failedImport"
import { NewLinkForm } from "./NewLinkForm"
import { useClipboardText } from "./useClipboardText"
import { useRecoveryTexts } from "./useRecoveryTexts"

/** Under the recovery step, always in sight: the new link, or one more try. */
export function RecoveryActionsUI({
  failed,
  pasteReady,
  pending,
  error,
  onNewLink,
  onTryAgain,
  onOtherGroups,
}: {
  failed: FailedImport
  pasteReady: boolean
  pending: boolean
  error: string | null
  onNewLink: (link: string) => void
  onTryAgain: () => void
  onOtherGroups: () => void
}) {
  const texts = useRecoveryTexts()
  const clipboard = useClipboardText()
  const [otherLink, setOtherLink] = useState(false)
  const { next, linkPage, guides } = planOf(failed)

  const main = {
    try_again: { label: texts.tryAgain.button, onClick: onTryAgain },
    other_groups: { label: texts.otherGroups, onClick: onOtherGroups },
    no_link: null,
    new_link: null,
  }[next]

  if (next === "new_link" || otherLink)
    return (
      <Stack spacing={2} sx={{ width: "100%", alignItems: "flex-start" }}>
        <NewLinkForm
          failedLink={failed.pasted.url}
          isLater={!pasteReady && (linkPage !== null || guides.length > 1)}
          pending={pending}
          error={error}
          clipboard={clipboard}
          onSubmit={onNewLink}
        />
        {main && (
          <Button
            variant="text"
            disabled={pending}
            onClick={() => {
              // Allowed later by the browser, it would start another import.
              clipboard.forget()
              main.onClick()
            }}
          >
            {main.label}
          </Button>
        )}
      </Stack>
    )
  return (
    <Stack spacing={2} sx={{ width: "100%" }}>
      {(pending || error) && (
        <Typography
          variant="body2"
          role={pending ? "status" : "alert"}
          sx={{ color: pending ? "text.secondary" : "error.main" }}
        >
          {pending ? texts.paste.pending : error}
        </Typography>
      )}
      <Stack
        direction="row"
        spacing={3}
        sx={{ justifyContent: "flex-end", flexWrap: "wrap" }}
      >
        <Button
          variant={main ? "text" : "outlined"}
          disabled={pending}
          onClick={() => setOtherLink(true)}
        >
          {main ? texts.tryAgain.otherLink : texts.noLink.otherLink}
        </Button>
        {main && (
          <AppButton loading={pending} onClick={main.onClick}>
            {main.label}
          </AppButton>
        )}
      </Stack>
    </Stack>
  )
}
