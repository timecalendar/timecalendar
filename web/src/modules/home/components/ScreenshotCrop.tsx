import Box from "@mui/material/Box"
import { useColorScheme, type SxProps, type Theme } from "@mui/material/styles"

type SxItem = Exclude<SxProps<Theme>, ReadonlyArray<unknown>>
const toSxArray = (sx?: SxProps<Theme>): ReadonlyArray<SxItem> =>
  sx ? (Array.isArray(sx) ? (sx as ReadonlyArray<SxItem>) : [sx as SxItem]) : []

const SHOT_W = 1206
const SHOT_H = 2622

export type ScreenshotCropProps = {
  src: string
  darkSrc?: string
  alt: string
  /** Region of the 1206 x 2622 capture to show, in source pixels. */
  x?: number
  y: number
  w?: number
  h: number
  radius?: number
  eager?: boolean
  fetchPriority?: "high" | "low" | "auto"
  sx?: SxProps<Theme>
}

/**
 * Crops a focused region from a real TimeCalendar 4 mobile screenshot.
 * Uses `<picture>` media matching so visitors only download their active theme
 * capture without flashing during SSR, while honoring explicit theme overrides.
 */
export function ScreenshotCrop({
  src,
  darkSrc,
  alt,
  x = 0,
  y,
  w = SHOT_W,
  h,
  radius = 20,
  eager = false,
  fetchPriority,
  sx,
}: ScreenshotCropProps) {
  const { mode } = useColorScheme()
  const darkMedia =
    mode === "dark"
      ? "all"
      : mode === "light"
        ? "not all"
        : "(prefers-color-scheme: dark)"

  const imgStyle = {
    position: "absolute",
    maxWidth: "none",
    width: `${(SHOT_W / w) * 100}%`,
    height: `${(SHOT_H / h) * 100}%`,
    left: `${(-x / w) * 100}%`,
    top: `${(-y / h) * 100}%`,
  } as const

  return (
    <Box
      sx={[
        (theme) => {
          const { palette } = theme.vars ?? theme
          return {
            position: "relative",
            overflow: "hidden",
            aspectRatio: `${w} / ${h}`,
            borderRadius: `${radius}px`,
            border: "1px solid",
            borderColor: palette.border.default,
            backgroundColor: palette.bg.surface,
            boxShadow:
              "0 2px 4px rgba(28, 27, 25, 0.08), 0 18px 38px -16px rgba(28, 27, 25, 0.28)",
            "& img": { display: "block" },
            ...theme.applyStyles("dark", {
              boxShadow:
                "0 2px 6px rgba(0, 0, 0, 0.5), 0 18px 38px -16px rgba(0, 0, 0, 0.78)",
              ...(darkSrc ? {} : { "& img": { filter: "brightness(0.92)" } }),
            }),
          }
        },
        ...toSxArray(sx),
      ]}
    >
      <picture style={{ display: "contents" }}>
        {darkSrc && <source srcSet={darkSrc} media={darkMedia} />}
        <img
          src={src}
          alt={alt}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={fetchPriority}
          decoding={eager ? "sync" : "async"}
          style={imgStyle}
        />
      </picture>
    </Box>
  )
}
