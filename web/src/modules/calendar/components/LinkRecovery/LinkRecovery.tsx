import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import TextField from "@mui/material/TextField"
import Typography from "@mui/material/Typography"
import { shortenPasted } from "@timecalendar/client-core/import-recovery"
import { useEffect, useRef, useState } from "react"
import { useToast } from "@/lib/useToast"
import { type FailedImport, planOf } from "./failedImport"
import { NewLinkStep } from "./NewLinkStep"
import { PastedLinkUI } from "./PastedLinkUI"
import { useRecoveryTexts } from "./useRecoveryTexts"
import { WithoutLinkUI } from "./WithoutLinkUI"

/**
 * The step after a link that gave no calendar: what it is, why it cannot work,
 * and what to do next. One import in four goes through it, so it is a part of
 * the journey and not an error message.
 */
export function LinkRecovery({
  failed,
  pasteReady,
  onPasteReady,
  onAddByHand,
}: {
  failed: FailedImport
  pasteReady: boolean
  onPasteReady: () => void
  onAddByHand: () => void
}) {
  const texts = useRecoveryTexts()
  const toast = useToast()
  const step = useRef<HTMLDivElement>(null)
  const [messageShown, setMessageShown] = useState(false)
  const recovery = planOf(failed)
  const { title, body } = texts.reasons[recovery.words]
  const repeated = failed.repeats > 0
  const { next } = recovery
  const intro =
    repeated && next === "new_link"
      ? texts.again
      : repeated && next === "try_again"
        ? texts.tryAgain.stillNot
        : body

  // The field that had the focus is gone, or it is about another link.
  useEffect(() => {
    step.current?.focus({ preventScroll: true })
    step.current?.parentElement?.scrollTo?.({ top: 0 })
  }, [failed])

  const copyMessage = () =>
    navigator.clipboard.writeText(texts.noLink.message).then(
      () => toast.success(texts.noLink.copied),
      // A browser can refuse: the message is then shown, to copy it by hand.
      () => setMessageShown(true),
    )

  return (
    <Box
      ref={step}
      tabIndex={-1}
      role="group"
      aria-label={title}
      sx={{ outline: "none", pt: intro ? 0 : 2, pb: 2 }}
    >
      <Stack spacing={6}>
        {intro && (
          <Typography sx={{ color: "text.secondary" }}>{intro}</Typography>
        )}
        {next === "new_link" && (
          <NewLinkStep
            key={recovery.reason}
            recovery={recovery}
            pasted={failed.pasted.url}
            pasteReady={pasteReady}
            onPasteReady={onPasteReady}
          />
        )}
        {next === "try_again" && (
          <>
            <PastedLinkUI link={shortenPasted(failed.pasted.url)} />
            {repeated && <WithoutLinkUI onAddByHand={onAddByHand} />}
          </>
        )}
        {next === "no_link" && (
          <WithoutLinkUI
            onAddByHand={onAddByHand}
            onCopyMessage={() => void copyMessage()}
          />
        )}
        {messageShown && (
          <TextField
            multiline
            value={texts.noLink.message}
            label={texts.noLink.copyMessage}
            slotProps={{ htmlInput: { readOnly: true } }}
          />
        )}
      </Stack>
    </Box>
  )
}
