import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"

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

/** The app icon (a calendar page with coloured courses) drawn as SVG. */
export const BrandGlyph = ({ size = 32 }: { size?: number }) => (
  <Box
    component="svg"
    viewBox="0 0 48 48"
    aria-hidden
    sx={{ width: size, height: size, flexShrink: 0, display: "block" }}
  >
    <rect x="1" y="3" width="46" height="44" rx="10" fill="#FFFFFF" />
    <rect
      x="1"
      y="3"
      width="46"
      height="44"
      rx="10"
      fill="none"
      stroke="#E3E2DE"
      strokeWidth="1.5"
    />
    <path
      d="M11 3h26a10 10 0 0 1 10 10v2H1v-2A10 10 0 0 1 11 3Z"
      fill="#E91E63"
    />
    <circle cx="14" cy="9" r="2.5" fill="#3A2530" />
    <circle cx="34" cy="9" r="2.5" fill="#3A2530" />
    <rect x="7" y="20" width="8" height="7" rx="1.5" fill="#EE9BE0" />
    <rect x="7" y="30" width="8" height="12" rx="1.5" fill="#FFE352" />
    <rect x="18" y="20" width="8" height="13" rx="1.5" fill="#9FEA93" />
    <rect x="18" y="36" width="8" height="6" rx="1.5" fill="#8EC5F8" />
    <rect x="29" y="20" width="8" height="17" rx="1.5" fill="#EE9BE0" />
    <rect x="38" y="20" width="4" height="22" rx="1.5" fill="#8EC5F8" />
  </Box>
)

export const BrandMark = ({
  size = "md",
  glyphOnly = false,
  inverse = false,
}: BrandMarkProps) => {
  const { glyph, text, gap } = SIZES[size]
  return (
    <Stack
      direction="row"
      spacing={gap}
      sx={{ alignItems: "center" }}
      role={glyphOnly ? "img" : undefined}
      aria-label={glyphOnly ? "TimeCalendar" : undefined}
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
          Time
          <Box
            component="span"
            sx={{ color: inverse ? "#FFFFFF" : "accent.fg" }}
          >
            Calendar
          </Box>
        </Typography>
      )}
    </Stack>
  )
}
