import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import type { Theme } from "@mui/material/styles"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { SUBJECT_EMOJIS } from "../../business/subjectOverrides"

const chipSx = (selected: boolean) => (theme: Theme) => {
  const { palette } = theme.vars ?? theme
  return {
    height: 34,
    borderRadius: `${theme.design.radius.sm}px`,
    border: "1px solid",
    // What is picked is in ink, as the answers of a question.
    borderColor: selected ? palette.fg.default : palette.border.default,
    boxShadow: selected ? `inset 0 0 0 1px ${palette.fg.default}` : "none",
    bgcolor: selected ? palette.bg.quiet : "transparent",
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
  const { t } = useTranslation("calendar")
  return (
    <Box>
      <Typography
        variant="label"
        component="p"
        sx={{ mb: 1.5, color: "text.secondary" }}
      >
        {t("subjects.editor.emoji")}
      </Typography>
      <Box
        role="group"
        aria-label={t("subjects.editor.emojiGroup")}
        sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}
      >
        <ButtonBase
          aria-label={t("subjects.editor.noEmoji")}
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
          {t("subjects.editor.noEmojiShort")}
        </ButtonBase>
        {SUBJECT_EMOJIS.map((item) => (
          <ButtonBase
            key={item.emoji}
            aria-label={t(`subjects.emojis.${item.name}`)}
            aria-pressed={value === item.emoji}
            title={t(`subjects.emojis.${item.name}`)}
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
