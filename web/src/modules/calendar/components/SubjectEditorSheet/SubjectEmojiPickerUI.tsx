import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import type { Theme } from "@mui/material/styles"
import Typography from "@mui/material/Typography"
import { SUBJECT_EMOJIS } from "../../business/subjectOverrides"

const chipSx = (selected: boolean) => (theme: Theme) => {
  const { palette } = theme.vars ?? theme
  return {
    height: 34,
    borderRadius: `${theme.design.radius.sm}px`,
    border: "1px solid",
    borderColor: selected ? palette.primary.main : palette.border.default,
    bgcolor: selected ? palette.bg.sunken : "transparent",
  }
}

/** No emoji, or one of the curated subject emojis. */
export function SubjectEmojiPickerUI({
  value,
  onChange,
}: {
  value: string
  onChange: (emoji: string) => void
}) {
  return (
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
          aria-pressed={value === ""}
          onClick={() => onChange("")}
          sx={[
            chipSx(value === ""),
            {
              px: 2,
              color: "text.secondary",
              fontSize: "0.75rem",
              fontWeight: 600,
            },
          ]}
        >
          Aucun
        </ButtonBase>
        {SUBJECT_EMOJIS.map((item) => (
          <ButtonBase
            key={item.emoji}
            aria-label={item.label}
            aria-pressed={value === item.emoji}
            title={item.label}
            onClick={() => onChange(item.emoji)}
            sx={[chipSx(value === item.emoji), { width: 36, fontSize: "1rem" }]}
          >
            {item.emoji}
          </ButtonBase>
        ))}
      </Box>
    </Box>
  )
}
