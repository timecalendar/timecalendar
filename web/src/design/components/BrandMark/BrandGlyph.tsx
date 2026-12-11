import Box from "@mui/material/Box"

export type BrandGlyphProps = { size?: number }

/** The app icon (a calendar page with coloured courses) drawn as SVG. */
export const BrandGlyph = ({ size = 32 }: BrandGlyphProps) => (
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
