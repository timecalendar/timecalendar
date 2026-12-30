import Box from "@mui/material/Box"
import type { Theme } from "@mui/material/styles"
import brandGlyphDarkUrl from "./brand-glyph-dark.svg?url"
import brandGlyphLightUrl from "./brand-glyph-light.svg?url"

export type BrandGlyphProps = { size?: number }

const glyphBoxSx = (theme: Theme) => ({
  display: "inline-block",
  flexShrink: 0,
  "& > img": {
    display: "block",
    width: "100%",
    height: "100%",
  },
  "& > .tc-brand-glyph-dark": {
    display: "none",
  },
  ...theme.applyStyles("dark", {
    "& > .tc-brand-glyph-light": { display: "none" },
    "& > .tc-brand-glyph-dark": { display: "block" },
  }),
})

/** The flat 2026 app icon (a calendar card with coloured courses) rendered from static SVG assets. */
export const BrandGlyph = ({ size = 32 }: BrandGlyphProps) => (
  <Box
    component="span"
    aria-hidden
    style={{ width: size, height: size }}
    sx={glyphBoxSx}
  >
    <img
      src={brandGlyphLightUrl}
      alt=""
      width={size}
      height={size}
      className="tc-brand-glyph-light"
    />
    <img
      src={brandGlyphDarkUrl}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      className="tc-brand-glyph-dark"
    />
  </Box>
)
