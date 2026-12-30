import Box from "@mui/material/Box"
import type { SxProps, Theme } from "@mui/material/styles"

type SxItem = Exclude<SxProps<Theme>, ReadonlyArray<unknown>>
const toSxArray = (sx?: SxProps<Theme>): ReadonlyArray<SxItem> =>
  sx ? (Array.isArray(sx) ? (sx as ReadonlyArray<SxItem>) : [sx as SxItem]) : []

export type PhoneFrameProps = {
  lightSrc: string
  darkSrc?: string
  alt: string
  width?: number | string
  eager?: boolean
  onClick?: () => void
  interactiveLabel?: string
  sx?: SxProps<Theme>
}

/**
 * Minimal flat phone bezel displaying a real TimeCalendar 4 screenshot.
 * Switches light/dark captures via CSS variables / [data-dark] so SSR and
 * client hydration never flash the wrong theme.
 */
export function PhoneFrame({
  lightSrc,
  darkSrc,
  alt,
  width = "100%",
  eager = false,
  onClick,
  interactiveLabel,
  sx,
}: PhoneFrameProps) {
  const interactive = typeof onClick === "function"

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
            "& .tc-shot-dark": {
              display: "none",
            },
            ...theme.applyStyles("dark", {
              borderColor: "#3A3A40",
              backgroundColor: "#09090B",
              ...(darkSrc
                ? {
                    "& .tc-shot-light": { display: "none" },
                    "& .tc-shot-dark": { display: "block" },
                  }
                : {}),
            }),
          }
        },
        ...toSxArray(sx),
      ]}
    >
      <span className="tc-shot-screen">
        <img
          src={lightSrc}
          alt={alt}
          width={1206}
          height={2622}
          loading={eager ? "eager" : "lazy"}
          className={darkSrc ? "tc-shot-img tc-shot-light" : "tc-shot-img"}
        />
        {darkSrc && (
          <img
            src={darkSrc}
            alt={alt}
            width={1206}
            height={2622}
            loading="lazy"
            className="tc-shot-img tc-shot-dark"
          />
        )}
      </span>
    </Box>
  )
}
