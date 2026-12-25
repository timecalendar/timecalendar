import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import {
  recoveryIntro,
  shortenPasted,
} from "@timecalendar/client-core/import-recovery"
import { useEffect, useRef, useState } from "react"
import { useToast } from "@/lib/useToast"
import { CalendarTextFieldUI } from "../CalendarTextFieldUI"
import { type FailedImport, planOf } from "./failedImport"
import { NewLinkStep } from "./NewLinkStep"
import { PastedLinkUI } from "./PastedLinkUI"
import { useRecoveryTexts } from "./useRecoveryTexts"
import { useShownGuides } from "./useShownGuides"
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
  // For this failure only: the next one has other words.
  const [messageFor, setMessageFor] = useState<FailedImport | null>(null)
  const recovery = planOf(failed)
  const { guides, onGuides } = useShownGuides(failed)
  const { title } = texts.reasons[recovery.words]
  const { next } = recovery
  const isRepeated = failed.repeats > 0
  const fromGroups = failed.pasted.groups !== undefined
  const intro = recoveryIntro(texts, recovery, { isRepeated, fromGroups })

  // The field that had the focus is gone, or it is about another link.
  useEffect(() => {
    step.current?.focus({ preventScroll: true })
  }, [failed])

  // A browser can refuse: the message is then shown, to copy it by hand.
  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(texts.noLink.message)
      toast.success(texts.noLink.copied)
    } catch {
      setMessageFor(failed)
    }
  }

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
            recovery={recovery}
            guides={guides}
            onGuides={onGuides}
            pasted={failed.pasted.url}
            pasteReady={pasteReady}
            onPasteReady={onPasteReady}
          />
        )}
        {next === "try_again" && (
          <>
            {!fromGroups && (
              <PastedLinkUI link={shortenPasted(failed.pasted.url)} />
            )}
            {isRepeated && <WithoutLinkUI onAddByHand={onAddByHand} />}
          </>
        )}
        {next === "other_groups" && <WithoutLinkUI onAddByHand={onAddByHand} />}
        {next === "no_link" && (
          <WithoutLinkUI
            onAddByHand={onAddByHand}
            onCopyMessage={() => void copyMessage()}
          />
        )}
        {messageFor === failed && (
          <CalendarTextFieldUI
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
