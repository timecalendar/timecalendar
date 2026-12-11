import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import RestartAltRounded from "@mui/icons-material/RestartAltRounded"
import SearchRounded from "@mui/icons-material/SearchRounded"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import InputAdornment from "@mui/material/InputAdornment"
import Stack from "@mui/material/Stack"
import TextField from "@mui/material/TextField"
import Typography from "@mui/material/Typography"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import { AppButton, ResponsiveSheet, StatusBadge } from "@/design/components"
import { eventColorVars, eventVarsSx } from "../helpers/eventStyle"
import type { DistinctSubject } from "../helpers/subjectOverrides"
import type { WorkspaceStore } from "../store/calendarStore"

export type SubjectsManagerSheetProps = {
  open: boolean
  subjects: readonly DistinctSubject[]
  store: WorkspaceStore
  onSelectSubject: (subject: DistinctSubject) => void
  onClose: () => void
}

/** Active subjects catalog: rename, recolor, add emojis, or reset all. */
export function SubjectsManagerSheet({
  open,
  subjects,
  store,
  onSelectSubject,
  onClose,
}: SubjectsManagerSheetProps) {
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

  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      width={500}
      title="Matières"
      actions={
        customizedCount > 0 ? (
          <AppButton
            variant="text"
            color="error"
            size="small"
            startIcon={<RestartAltRounded />}
            onClick={() => {
              const snapshot = store.getSnapshot()
              store.resetAllSubjectRules()
              toast("Matières réinitialisées", {
                action: {
                  label: "Annuler",
                  onClick: () =>
                    store.restoreSubjectRulesSnapshot({
                      subjects: snapshot.subjects,
                      examOverrides: snapshot.examOverrides,
                    }),
                },
              })
            }}
          >
            Tout réinitialiser
          </AppButton>
        ) : undefined
      }
    >
      <Stack spacing={3} sx={{ pb: 2 }}>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          Renommez un cours, changez sa couleur ou ajoutez un emoji.
        </Typography>

        {subjects.length > 5 && (
          <TextField
            size="small"
            fullWidth
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filtrer les matières…"
            slotProps={{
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
              ? "Aucune matière trouvée dans les calendriers affichés."
              : "Aucune matière ne correspond à votre filtre."}
          </Typography>
        ) : (
          <Stack spacing={1.5}>
            {filtered.map((subject) => (
              <ButtonBase
                key={subject.key}
                onClick={() => onSelectSubject(subject)}
                style={eventColorVars(subject.effectiveColor)}
                sx={[
                  eventVarsSx,
                  (theme) => {
                    const { palette } = theme.vars ?? theme
                    return {
                      display: "flex",
                      alignItems: "center",
                      gap: 2.5,
                      width: "100%",
                      textAlign: "left",
                      px: 3,
                      py: 2,
                      borderRadius: `${theme.design.radius.md}px`,
                      border: `1px solid ${palette.border.default}`,
                      bgcolor: palette.bg.surface,
                      transition: "background-color 120ms ease",
                      "&:hover": { bgcolor: palette.bg.sunken },
                      "&.Mui-focusVisible": {
                        outline: `2px solid ${palette.border.focus}`,
                        outlineOffset: 2,
                      },
                    }
                  },
                ]}
              >
                <Box
                  aria-hidden
                  sx={{
                    width: 12,
                    height: 12,
                    borderRadius: "50%",
                    flexShrink: 0,
                    backgroundColor: "var(--ev-accent)",
                  }}
                />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    variant="body2"
                    sx={{
                      fontWeight: 700,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {subject.displayTitle}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      color: "text.secondary",
                      display: "block",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {(() => {
                      const count =
                        subject.occurrences > 0
                          ? `${subject.occurrences} séance${subject.occurrences > 1 ? "s" : ""}`
                          : "Absent du calendrier actuel"
                      return subject.displayTitle !== subject.rawTitle
                        ? `${subject.rawTitle} (${count})`
                        : count
                    })()}
                  </Typography>
                </Box>
                {subject.examRule === "forced" && (
                  <StatusBadge label="Examen" tone="info" />
                )}
                <ChevronRightRounded
                  aria-hidden
                  sx={{ color: "text.secondary", fontSize: 18, flexShrink: 0 }}
                />
              </ButtonBase>
            ))}
          </Stack>
        )}
      </Stack>
    </ResponsiveSheet>
  )
}
