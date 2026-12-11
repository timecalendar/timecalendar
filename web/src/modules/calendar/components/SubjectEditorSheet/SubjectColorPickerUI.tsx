import CheckRounded from "@mui/icons-material/CheckRounded"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import Typography from "@mui/material/Typography"
import { SUBJECT_PALETTE } from "../../business/subjectOverrides"

export type SubjectColorPickerUIProps = {
  value: string
  /** The feed's colour, offered first when the palette lacks it. */
  feedColor: string
  onChange: (color: string) => void
}

/** The subject palette (plus the feed's own colour), one swatch each. */
export function SubjectColorPickerUI({
  value,
  feedColor,
  onChange,
}: SubjectColorPickerUIProps) {
  const swatches: { hex: string; label: string }[] = [
    ...(!SUBJECT_PALETTE.some((item) => item.hex === feedColor)
      ? [{ hex: feedColor, label: "Couleur d’origine" }]
      : []),
    ...SUBJECT_PALETTE,
  ]
  return (
    <Box>
      <Typography
        variant="label"
        component="p"
        sx={{ mb: 1.5, color: "text.secondary" }}
      >
        Couleur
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
          const selected = swatch.hex === value
          return (
            <ButtonBase
              key={swatch.hex}
              aria-label={swatch.label}
              aria-pressed={selected}
              title={swatch.label}
              onClick={() => onChange(swatch.hex)}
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
  )
}
