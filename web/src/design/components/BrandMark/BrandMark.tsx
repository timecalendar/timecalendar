import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { Trans, useTranslation } from "react-i18next"
import { BrandGlyph } from "./BrandGlyph"

export { BrandGlyph, type BrandGlyphProps } from "./BrandGlyph"

const SIZES = {
  sm: { glyph: 24, text: "1rem", gap: 1.5 },
  md: { glyph: 32, text: "1.25rem", gap: 2 },
  lg: { glyph: 48, text: "1.75rem", gap: 3 },
} as const

export type BrandMarkProps = {
  size?: keyof typeof SIZES
  /** Hides the wordmark, e.g. in a compact header. The glyph keeps an accessible name. */
  glyphOnly?: boolean
  /** On a brand-coloured ground: white wordmark. */
  inverse?: boolean
}

export const BrandMark = ({
  size = "md",
  glyphOnly = false,
  inverse = false,
}: BrandMarkProps) => {
  const { t } = useTranslation("design")
  const { glyph, text, gap } = SIZES[size]
  return (
    <Stack
      direction="row"
      spacing={gap}
      sx={{ alignItems: "center" }}
      role={glyphOnly ? "img" : undefined}
      aria-label={glyphOnly ? t("brand.name") : undefined}
    >
      <BrandGlyph size={glyph} />
      {!glyphOnly && (
        <Typography
          component="span"
          sx={{
            fontSize: text,
            fontWeight: 800,
            letterSpacing: "-0.03em",
            lineHeight: 1,
            color: inverse ? "#FFFFFF" : "fg.default",
          }}
        >
          <Trans
            t={t}
            i18nKey="brand.wordmark"
            components={{
              accent: (
                <Box
                  component="span"
                  sx={{ color: inverse ? "#FFFFFF" : "accent.fg" }}
                />
              ),
            }}
          />
        </Typography>
      )}
    </Stack>
  )
}
