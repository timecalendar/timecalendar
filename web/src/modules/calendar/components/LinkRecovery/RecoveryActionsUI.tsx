import Button from "@mui/material/Button"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useState } from "react"
import { AppButton } from "@timecalendar/design/components"
import { type FailedImport, planOf } from "./failedImport"
import { NewLinkForm } from "./NewLinkForm"
import { useRecoveryTexts } from "./useRecoveryTexts"

/** Under the recovery step, always in sight: the new link, or one more try. */
export function RecoveryActionsUI({
  failed,
  pasteReady,
  pending,
  error,
  onTry,
}: {
  failed: FailedImport
  pasteReady: boolean
  pending: boolean
  error: string | null
  onTry: (link: string) => void
}) {
  const texts = useRecoveryTexts()
  const [otherLink, setOtherLink] = useState(false)
  const { next, linkPage, guides } = planOf(failed)

  if (next === "new_link" || otherLink)
    return (
      <NewLinkForm
        failedLink={failed.pasted.url}
        isLater={!pasteReady && (linkPage !== null || guides.length > 1)}
        pending={pending}
        error={error}
        onSubmit={onTry}
      />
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
          variant={next === "try_again" ? "text" : "outlined"}
          disabled={pending}
          onClick={() => setOtherLink(true)}
        >
          {next === "try_again"
            ? texts.tryAgain.otherLink
            : texts.noLink.otherLink}
        </Button>
        {next === "try_again" && (
          <AppButton loading={pending} onClick={() => onTry(failed.pasted.url)}>
            {texts.tryAgain.button}
          </AppButton>
        )}
      </Stack>
    </Stack>
  )
}
