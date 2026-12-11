import CheckRounded from "@mui/icons-material/CheckRounded"
import RestartAltRounded from "@mui/icons-material/RestartAltRounded"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import Stack from "@mui/material/Stack"
import TextField from "@mui/material/TextField"
import ToggleButton from "@mui/material/ToggleButton"
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup"
import Typography from "@mui/material/Typography"
import { useState } from "react"
import { toast } from "sonner"
import { AppButton, ResponsiveSheet } from "@/design/components"
import {
  formatSubjectDisplayTitle,
  normalizeHexColor,
  SUBJECT_EMOJIS,
  SUBJECT_NOTE_MAX_LENGTH,
  SUBJECT_PALETTE,
  SUBJECT_TITLE_MAX_LENGTH,
  type DistinctSubject,
  type SubjectExamRule,
} from "../helpers/subjectOverrides"
import type { WorkspaceStore } from "../store/calendarStore"
import type { WorkspaceEvent } from "../types"
import { CalendarEventTile } from "./CalendarEventTile"

export type SubjectEditorSheetProps = {
  subject: DistinctSubject | null
  open: boolean
  store: WorkspaceStore
  onClose: () => void
}

/**
 * Local-first editor for one course subject (name, OKLCH color swatch, emoji,
 * exam rule, and persistent note), with a live calendar tile preview.
 */
export function SubjectEditorSheet({
  subject,
  open,
  store,
  onClose,
}: SubjectEditorSheetProps) {
  return (
    <ResponsiveSheet
      open={open && subject !== null}
      onClose={onClose}
      width={480}
      title="Personnaliser la matière"
    >
      {subject && (
        <SubjectEditorForm
          key={subject.key}
          subject={subject}
          store={store}
          onClose={onClose}
        />
      )}
    </ResponsiveSheet>
  )
}

function SubjectEditorForm({
  subject,
  store,
  onClose,
}: {
  subject: DistinctSubject
  store: WorkspaceStore
  onClose: () => void
}) {
  const feedColor =
    normalizeHexColor(subject.feedColor) ?? SUBJECT_PALETTE[4].hex
  const initialColor = normalizeHexColor(subject.effectiveColor) ?? feedColor
  const [customTitle, setCustomTitle] = useState(
    subject.rule?.customTitle ?? "",
  )
  const [color, setColor] = useState(initialColor)
  const [emoji, setEmoji] = useState(subject.rule?.emoji ?? "")
  const [note, setNote] = useState(subject.rule?.note ?? "")
  const [examRule, setExamRule] = useState<SubjectExamRule>(subject.examRule)

  const dirty =
    customTitle.trim() !== (subject.rule?.customTitle ?? "").trim() ||
    color !== initialColor ||
    emoji !== (subject.rule?.emoji ?? "") ||
    note.trim() !== (subject.rule?.note ?? "").trim() ||
    examRule !== subject.examRule

  const swatches: { hex: string; label: string }[] = [
    ...(!SUBJECT_PALETTE.some((item) => item.hex === feedColor)
      ? [{ hex: feedColor, label: "Couleur d’origine" }]
      : []),
    ...SUBJECT_PALETTE,
  ]

  const previewTitle = formatSubjectDisplayTitle(subject.rawTitle, {
    rawTitle: subject.rawTitle,
    customTitle: customTitle.trim() || undefined,
    emoji: emoji || undefined,
  })
  const previewEvent: WorkspaceEvent = {
    key: `preview:${subject.key}`,
    uid: `preview:${subject.key}`,
    title: previewTitle,
    start: "2026-12-15T08:00:00.000Z",
    end: "2026-12-15T10:00:00.000Z",
    allDay: false,
    type: examRule === "forced" ? "exam" : "cm",
    color,
    location: "Amphi A",
    description: null,
    teachers: [],
    tags: [],
    canceled: false,
    calendarId: "preview",
    calendarName: "Aperçu",
    calendarColor: color,
  }

  const handleSave = () => {
    store.saveSubjectRule({
      rawTitle: subject.rawTitle,
      customTitle,
      customColor: color === feedColor ? undefined : color,
      emoji,
      note,
      examRule,
    })
    toast.success("Matière enregistrée")
    onClose()
  }

  const handleReset = () => {
    const snapshot = store.getSnapshot()
    store.resetSubjectRule(subject.key)
    toast("Matière réinitialisée", {
      action: {
        label: "Annuler",
        onClick: () =>
          store.restoreSubjectRulesSnapshot({
            subjects: snapshot.subjects,
            examOverrides: snapshot.examOverrides,
          }),
      },
    })
    onClose()
  }

  return (
    <Stack spacing={4} sx={{ pb: 2 }}>
      <Box>
        <Typography
          variant="label"
          component="p"
          sx={{ mb: 1.5, color: "text.secondary" }}
        >
          Aperçu sur le calendrier
        </Typography>
        <Box sx={{ height: 68, pointerEvents: "none" }} aria-hidden>
          <CalendarEventTile event={previewEvent} timeText="09:00 – 11:00" />
        </Box>
      </Box>

      <Box>
        <TextField
          fullWidth
          size="small"
          label="Nom affiché"
          placeholder={subject.rawTitle}
          value={customTitle}
          onChange={(event) => setCustomTitle(event.target.value)}
          slotProps={{
            htmlInput: { maxLength: SUBJECT_TITLE_MAX_LENGTH },
          }}
          helperText={`Nom d’origine : ${subject.rawTitle}`}
        />
        {customTitle.trim() && (
          <AppButton
            size="small"
            variant="text"
            onClick={() => setCustomTitle("")}
            sx={{ mt: 0.5 }}
          >
            Utiliser le nom d’origine
          </AppButton>
        )}
      </Box>

      <Box>
        <Typography
          variant="label"
          component="p"
          sx={{ mb: 1.5, color: "text.secondary" }}
        >
          Couleur (contraste AA automatique)
        </Typography>
        <Box
          role="group"
          aria-label="Couleur de la matière"
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(36px, 1fr))",
            gap: 1.5,
          }}
        >
          {swatches.map((swatch) => {
            const selected = swatch.hex === color
            return (
              <ButtonBase
                key={swatch.hex}
                aria-label={swatch.label}
                aria-pressed={selected}
                title={swatch.label}
                onClick={() => setColor(swatch.hex)}
                sx={(theme) => {
                  const { palette } = theme.vars ?? theme
                  return {
                    width: 34,
                    height: 34,
                    borderRadius: "50%",
                    backgroundColor: swatch.hex,
                    color: "#FFFFFF",
                    boxShadow: selected
                      ? `0 0 0 2px ${palette.bg.raised}, 0 0 0 4px ${palette.fg.default}`
                      : "inset 0 0 0 1px rgba(0,0,0,0.12)",
                    transition: "transform 120ms ease",
                    "&:hover": { transform: "scale(1.08)" },
                    "&.Mui-focusVisible": {
                      outline: `2px solid ${palette.border.focus}`,
                      outlineOffset: 3,
                    },
                  }
                }}
              >
                {selected && <CheckRounded sx={{ fontSize: 18 }} />}
              </ButtonBase>
            )
          })}
        </Box>
      </Box>

      <Box>
        <Typography
          variant="label"
          component="p"
          sx={{ mb: 1.5, color: "text.secondary" }}
        >
          Emoji
        </Typography>
        <Box
          role="group"
          aria-label="Emoji de la matière"
          sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}
        >
          <ButtonBase
            aria-label="Aucun emoji"
            aria-pressed={emoji === ""}
            onClick={() => setEmoji("")}
            sx={(theme) => {
              const { palette } = theme.vars ?? theme
              return {
                px: 2,
                height: 34,
                borderRadius: `${theme.design.radius.sm}px`,
                border: "1px solid",
                borderColor:
                  emoji === "" ? palette.primary.main : palette.border.default,
                bgcolor: emoji === "" ? palette.bg.sunken : "transparent",
                color: "text.secondary",
                fontSize: "0.75rem",
                fontWeight: 600,
              }
            }}
          >
            Aucun
          </ButtonBase>
          {SUBJECT_EMOJIS.map((item) => {
            const selected = emoji === item.emoji
            return (
              <ButtonBase
                key={item.emoji}
                aria-label={item.label}
                aria-pressed={selected}
                title={item.label}
                onClick={() => setEmoji(item.emoji)}
                sx={(theme) => {
                  const { palette } = theme.vars ?? theme
                  return {
                    width: 36,
                    height: 34,
                    borderRadius: `${theme.design.radius.sm}px`,
                    border: "1px solid",
                    borderColor: selected
                      ? palette.primary.main
                      : palette.border.default,
                    bgcolor: selected ? palette.bg.sunken : "transparent",
                    fontSize: "1rem",
                  }
                }}
              >
                {item.emoji}
              </ButtonBase>
            )
          })}
        </Box>
      </Box>

      <Box>
        <Typography
          variant="label"
          component="p"
          sx={{ mb: 1.5, color: "text.secondary" }}
        >
          Examens (toutes les séances de cette matière)
        </Typography>
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          aria-label="Règle d’examen pour cette matière"
          value={examRule}
          onChange={(_event, value: SubjectExamRule | null) => {
            if (value) setExamRule(value)
          }}
        >
          <ToggleButton value="auto">Auto</ToggleButton>
          <ToggleButton value="forced">Toujours examen</ToggleButton>
          <ToggleButton value="dismissed">Jamais examen</ToggleButton>
        </ToggleButtonGroup>
      </Box>

      <TextField
        fullWidth
        multiline
        minRows={2}
        maxRows={4}
        size="small"
        label="Note de la matière (optionnel)"
        placeholder="Bâtiment, matériel à apporter, lien Moodle…"
        value={note}
        onChange={(event) => setNote(event.target.value)}
        slotProps={{ htmlInput: { maxLength: SUBJECT_NOTE_MAX_LENGTH } }}
        helperText="Affichée sur chaque cours de cette matière · stockée uniquement sur cet appareil."
      />

      <Stack
        direction="row"
        spacing={2}
        sx={{ pt: 1, justifyContent: "space-between", alignItems: "center" }}
      >
        {subject.isCustomized ? (
          <AppButton
            variant="text"
            color="error"
            startIcon={<RestartAltRounded />}
            onClick={handleReset}
          >
            Réinitialiser
          </AppButton>
        ) : (
          <span />
        )}
        <Stack direction="row" spacing={2}>
          <AppButton variant="text" onClick={onClose}>
            Annuler
          </AppButton>
          <AppButton variant="contained" disabled={!dirty} onClick={handleSave}>
            Enregistrer
          </AppButton>
        </Stack>
      </Stack>
    </Stack>
  )
}
