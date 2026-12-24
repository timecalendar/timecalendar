import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useEffect, useMemo, useRef } from "react"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { useCopy } from "@/lib/useCopy"
import { useWorkspaceStore } from "@/modules/calendar/store/calendarStore"
import { readUnsentItems, toCopy } from "../business/unsentItems"
import type { Losing } from "../business/useLosing"

/** How many edits would be lost, which ones, and their texts to copy. */
export function LossWarning({ losing }: { losing: Losing }) {
  const { t } = useTranslation(["account", "calendar"])
  const copyText = useCopy()
  const warning = useRef<HTMLDivElement>(null)
  const workspace = useWorkspaceStore()
  const { list, askedAgain } = losing
  const items = useMemo(
    () => (list ? readUnsentItems(workspace, list) : []),
    [workspace, list],
  )

  // A second press of the same key must not confirm the new number.
  useEffect(() => {
    if (askedAgain > 0) warning.current?.focus()
  }, [askedAgain])

  if (!list?.count) return null
  return (
    <Stack spacing={3}>
      <Alert ref={warning} severity="warning" tabIndex={-1}>
        {t("signOut.lost", { count: list.count })}
      </Alert>
      {items.length > 0 && (
        <Stack spacing={2} sx={{ alignItems: "flex-start" }}>
          <Stack
            component="ul"
            spacing={2}
            sx={{ listStyle: "none", m: 0, p: 0 }}
          >
            {items.map(({ id, name, text }) => (
              <Typography
                key={id}
                component="li"
                sx={{ overflowWrap: "anywhere", whiteSpace: "pre-line" }}
              >
                <strong>{name}</strong>
                {text && `\n${text}`}
              </Typography>
            ))}
          </Stack>
          <AppButton
            variant="text"
            onClick={() =>
              void copyText(toCopy(items), {
                success: t("signOut.copied"),
                error: t("details.copyFailed", { ns: "calendar" }),
              })
            }
          >
            {t("signOut.copy")}
          </AppButton>
        </Stack>
      )}
    </Stack>
  )
}
