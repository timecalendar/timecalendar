import RestartAltRounded from "@mui/icons-material/RestartAltRounded"
import SearchRounded from "@mui/icons-material/SearchRounded"
import InputAdornment from "@mui/material/InputAdornment"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { AppButton, ResponsiveSheet } from "@timecalendar/design/components"
import { useToast } from "@/lib/useToast"
import type { DistinctSubject } from "../../business/subjectOverrides"
import { useSavedMessage } from "../../business/useSavedMessage"
import { workspaceActions } from "../../store/calendarStore"
import { CalendarTextFieldUI } from "../CalendarTextFieldUI"
import { SubjectRowUI } from "./SubjectRowUI"

export type SubjectsManagerSheetProps = {
  open: boolean
  subjects: readonly DistinctSubject[]
  onSelectSubject: (subject: DistinctSubject) => void
  onClose: () => void
}

/** Active subjects catalog: rename, recolor, add emojis, or reset all. */
export function SubjectsManagerSheet({
  open,
  subjects,
  onSelectSubject,
  onClose,
}: SubjectsManagerSheetProps) {
  const { t } = useTranslation("calendar")
  const toast = useToast()
  const savedMessage = useSavedMessage()
  const [query, setQuery] = useState("")
  const customizedCount = subjects.filter((s) => s.isCustomized).length

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("fr")
    if (!q) return subjects
    return subjects.filter(
      (s) =>
        s.displayTitle.toLocaleLowerCase("fr").includes(q) ||
        s.rawTitle.toLocaleLowerCase("fr").includes(q),
    )
  }, [subjects, query])

  const resetAll = async () => {
    const saved = await workspaceActions.resetAllSubjects()
    if (!saved) return
    toast(savedMessage(t("subjects.manager.resetDone")), {
      action: {
        label: t("subjects.manager.undo"),
        onClick: () => void saved.undo(),
      },
    })
  }

  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      width={500}
      title={t("subjects.manager.title")}
      actions={
        customizedCount > 0 ? (
          <AppButton
            variant="text"
            color="error"
            size="small"
            startIcon={<RestartAltRounded />}
            onClick={() => void resetAll()}
          >
            {t("subjects.manager.resetAll")}
          </AppButton>
        ) : undefined
      }
    >
      <Stack spacing={3} sx={{ pb: 2 }}>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {t("subjects.manager.intro")}
        </Typography>

        {subjects.length > 5 && (
          <CalendarTextFieldUI
            size="small"
            fullWidth
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("subjects.manager.filter")}
            slotProps={{
              htmlInput: { "aria-label": t("subjects.manager.filterLabel") },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRounded sx={{ fontSize: 18 }} />
                  </InputAdornment>
                ),
              },
            }}
          />
        )}

        {filtered.length === 0 ? (
          <Typography
            variant="body2"
            sx={{ color: "text.secondary", textAlign: "center", py: 4 }}
          >
            {subjects.length === 0
              ? t("subjects.manager.empty")
              : t("subjects.manager.noMatch")}
          </Typography>
        ) : (
          <Stack spacing={1.5}>
            {filtered.map((subject) => (
              <SubjectRowUI
                key={subject.key}
                subject={subject}
                onSelect={() => onSelectSubject(subject)}
              />
            ))}
          </Stack>
        )}
      </Stack>
    </ResponsiveSheet>
  )
}
