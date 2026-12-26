import Alert from "@mui/material/Alert"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { type Ref, useId, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { useCopy } from "@/lib/useCopy"
import { useRepeatWords } from "@/modules/calendar/business/useRepeatWords"
import { useWorkspaceStore } from "@/modules/calendar/store/calendarStore"
import { readUnsentItems, toCopy } from "../business/unsentItems"
import type { Loss } from "../business/useLosing"

export type LossWarningProps = {
  /** Of the sentence with the number. */
  ref?: Ref<HTMLDivElement>
  loss: Loss | null
}

/** How many edits would be lost, which ones, and their texts to copy. */
export function LossWarning({ ref, loss }: LossWarningProps) {
  const { t, i18n } = useTranslation(["account", "calendar"])
  const { language } = i18n
  const copyText = useCopy()
  const countId = useId()
  const workspace = useWorkspaceStore()
  const repeatWords = useRepeatWords()
  const items = useMemo(
    () =>
      loss
        ? readUnsentItems(workspace, loss.own, { repeatWords, language })
        : [],
    [workspace, loss, repeatWords, language],
  )

  if (!loss?.count) return null
  const titleOf = (label: (typeof items)[number]["label"], name: string) => {
    if (!label) return name
    // Only a date can have no name, once its event is gone.
    if (!name && (label === "removedDate" || label === "changedDate"))
      return t(`compare.fields.${label}`)
    return t(`signOut.item.${label}`, { name })
  }
  // Deletions, other pages and the copy set aside have no name here.
  const others = loss.count - items.length
  const texts = toCopy(items)
  return (
    <Stack spacing={3}>
      <Alert id={countId} ref={ref} severity="warning" tabIndex={-1}>
        {t("signOut.lost", { count: loss.count })}
      </Alert>
      {items.length > 0 && (
        <Stack spacing={2} sx={{ alignItems: "flex-start" }}>
          {/* A long list keeps the answers of the sheet on the screen. */}
          <Box
            role="region"
            aria-labelledby={countId}
            tabIndex={0}
            sx={{ width: "100%", maxHeight: "30dvh", overflowY: "auto" }}
          >
            <Stack
              component="ul"
              spacing={2}
              sx={{ listStyle: "none", m: 0, p: 0 }}
            >
              {items.map(({ id, label, name, text }) => (
                <Typography
                  key={id}
                  component="li"
                  sx={{ overflowWrap: "anywhere", whiteSpace: "pre-line" }}
                >
                  <strong>{titleOf(label, name)}</strong>
                  {text && `\n${text}`}
                </Typography>
              ))}
            </Stack>
          </Box>
          {/* Never under the end of the list, where nobody would look for it. */}
          {others > 0 && (
            <Typography>{t("signOut.others", { count: others })}</Typography>
          )}
          {texts && (
            <AppButton
              variant="text"
              onClick={() =>
                void copyText(texts, {
                  success: t("signOut.copied"),
                  error: t("details.copyFailed", { ns: "calendar" }),
                })
              }
            >
              {t("signOut.copy")}
            </AppButton>
          )}
        </Stack>
      )}
    </Stack>
  )
}
