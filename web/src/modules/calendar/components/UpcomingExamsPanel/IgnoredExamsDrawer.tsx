import ExpandLessRounded from "@mui/icons-material/ExpandLessRounded"
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useState } from "react"
import { AppButton } from "@timecalendar/design/components"
import type { WorkspaceEvent } from "../../types"
import { useTranslation } from "react-i18next"

export type IgnoredExamsDrawerProps = {
  events: readonly WorkspaceEvent[]
  onRestore: (event: WorkspaceEvent) => void
}

/** A quiet, collapsed list of dismissed auto-detected exams to restore. */
export function IgnoredExamsDrawer({
  events,
  onRestore,
}: IgnoredExamsDrawerProps) {
  const { t } = useTranslation("calendar")
  const [open, setOpen] = useState(false)
  return (
    <Box sx={{ mt: 1.5 }}>
      <ButtonBase
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          width: "100%",
          py: 1,
          px: 1,
          borderRadius: 1,
          color: "text.secondary",
        }}
      >
        <Typography variant="caption" sx={{ fontWeight: 600 }}>
          {t("exams.ignored", { count: events.length })}
        </Typography>
        {open ? (
          <ExpandLessRounded sx={{ fontSize: 16 }} />
        ) : (
          <ExpandMoreRounded sx={{ fontSize: 16 }} />
        )}
      </ButtonBase>
      {open && (
        <Stack spacing={1} sx={{ mt: 0.5 }}>
          {events.map((event) => (
            <Stack
              key={event.key}
              direction="row"
              spacing={1}
              sx={(theme) => {
                const { palette } = theme.vars ?? theme
                return {
                  alignItems: "center",
                  justifyContent: "space-between",
                  px: 1.5,
                  py: 1,
                  borderRadius: `${theme.design.radius.sm}px`,
                  border: `1px solid ${palette.border.default}`,
                }
              }}
            >
              <Typography
                variant="caption"
                sx={{
                  color: "text.secondary",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {event.title}
              </Typography>
              <AppButton
                size="small"
                variant="text"
                aria-label={t("exams.restoreLabel", { title: event.title })}
                onClick={() => onRestore(event)}
              >
                {t("exams.restore")}
              </AppButton>
            </Stack>
          ))}
        </Stack>
      )}
    </Box>
  )
}
