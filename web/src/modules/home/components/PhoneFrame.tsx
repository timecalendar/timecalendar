import Box from "@mui/material/Box"
import { useColorScheme, type SxProps, type Theme } from "@mui/material/styles"

type SxItem = Exclude<SxProps<Theme>, ReadonlyArray<unknown>>
const toSxArray = (sx?: SxProps<Theme>): ReadonlyArray<SxItem> =>
  sx ? (Array.isArray(sx) ? (sx as ReadonlyArray<SxItem>) : [sx as SxItem]) : []

export type PhoneFrameProps = {
  lightSrc: string
  darkSrc?: string
  alt: string
  width?: number | string
  eager?: boolean
  fetchPriority?: "high" | "low" | "auto"
  onClick?: () => void
  interactiveLabel?: string
  sx?: SxProps<Theme>
}

/**
 * Minimal flat phone bezel displaying a real TimeCalendar 4 screenshot.
 * Uses `<picture>` media matching so light/dark visitors only download their
 * active theme asset, while honoring explicit theme overrides after hydration.
 */
export function PhoneFrame({
  lightSrc,
  darkSrc,
  alt,
  width = "100%",
  eager = false,
  fetchPriority,
  onClick,
  interactiveLabel,
  sx,
}: PhoneFrameProps) {
  const interactive = typeof onClick === "function"
  const { mode } = useColorScheme()
  const darkMedia =
    mode === "dark"
      ? "all"
      : mode === "light"
        ? "not all"
        : "(prefers-color-scheme: dark)"

  return (
    <Box
      component={interactive ? "button" : "div"}
      type={interactive ? "button" : undefined}
      onClick={onClick}
      aria-label={interactive ? interactiveLabel : undefined}
      sx={[
        (theme) => {
          const { palette } = theme.vars ?? theme
          return {
            position: "relative",
            display: "block",
            width,
            p: "7px",
            borderRadius: "28px",
            border: "1.5px solid",
            borderColor: palette.border.strong,
            backgroundColor: "#161618",
            boxShadow: palette.elevation.md,
            textAlign: "start",
            appearance: interactive ? "none" : undefined,
            cursor: interactive ? "pointer" : "default",
            transition:
              "transform 200ms cubic-bezier(0.2, 0, 0, 1), border-color 160ms ease",
            "&:focus-visible": {
              outline: `2px solid ${palette.border.focus}`,
              outlineOffset: 3,
            },
            "& .tc-shot-screen": {
              display: "block",
              borderRadius: "21px",
              overflow: "hidden",
              backgroundColor: palette.bg.surface,
              aspectRatio: "1206 / 2622",
            },
            "& .tc-shot-img": {
              display: "block",
              width: "100%",
              height: "100%",
              objectFit: "cover",
            },
            ...theme.applyStyles("dark", {
              borderColor: "#3A3A40",
              backgroundColor: "#09090B",
            }),
          }
        },
        ...toSxArray(sx),
      ]}
    >
      <span className="tc-shot-screen">
        <picture style={{ display: "contents" }}>
          {darkSrc && <source srcSet={darkSrc} media={darkMedia} />}
          <img
            src={lightSrc}
            alt={alt}
            width={720}
            height={1565}
            loading={eager ? "eager" : "lazy"}
            fetchPriority={fetchPriority}
            decoding={eager ? "sync" : "async"}
            className="tc-shot-img"
          />
        </picture>
      </span>
    </Box>
  )
}
