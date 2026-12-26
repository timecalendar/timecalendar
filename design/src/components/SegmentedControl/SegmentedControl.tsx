import ToggleButton from "@mui/material/ToggleButton"
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup"

export type SegmentedControlProps<Value extends string> = {
  value: Value
  onChange: (value: Value) => void
  /** `shortcut` is the key that picks it, for screen readers. */
  options: readonly { value: Value; label: string; shortcut?: string }[]
  /** Names the group. */
  label: string
  /** `field`: as high as a field, on the whole width of the form. */
  variant?: "bar" | "field"
}

/** One choice among a few short ones, all in view. */
export const SegmentedControl = <Value extends string>({
  value,
  onChange,
  options,
  label,
  variant = "bar",
}: SegmentedControlProps<Value>) => (
  <ToggleButtonGroup
    exclusive
    size="small"
    value={value}
    onChange={(_, next: Value | null) => {
      if (next) onChange(next)
    }}
    aria-label={label}
    sx={(theme) => {
      const { palette } = theme.vars ?? theme
      const isField = variant === "field"
      return {
        flexShrink: 0,
        bgcolor: palette.bg.sunken,
        borderRadius: "10px",
        p: "3px",
        gap: "2px",
        // A large text puts them on several lines, uncut.
        ...(isField && { display: "flex", flexWrap: "wrap" }),
        "& .MuiToggleButton-root": {
          border: 0,
          borderRadius: "8px !important",
          px: { xs: 2, md: 3 },
          py: 1,
          fontSize: "0.8125rem",
          fontWeight: 650,
          lineHeight: 1.4,
          color: palette.fg.muted,
          textTransform: "none",
          ...(isField && {
            // As wide as its text, then equal parts of what is left.
            flex: "1 1 auto",
            minWidth: "max-content",
            px: 2.5,
            minHeight: theme.design.control.height.md - 6,
            fontSize: theme.typography.body2.fontSize,
            whiteSpace: "nowrap",
          }),
          "&.Mui-selected, &.Mui-selected:hover": {
            color: palette.fg.default,
            bgcolor: palette.bg.surface,
            // Lighter than its track in dark too, or it looks pressed in.
            ...theme.applyStyles("dark", { bgcolor: palette.bg.quiet }),
          },
          "&.Mui-selected": { boxShadow: palette.elevation.sm },
          // The high contrast mode of the system drops the grounds and the shadows.
          "@media (forced-colors: active)": {
            "&.Mui-selected, &.Mui-selected:hover": {
              forcedColorAdjust: "none",
              color: "HighlightText",
              bgcolor: "Highlight",
            },
          },
          "&.Mui-focusVisible": {
            outline: `${theme.design.focusRing.width}px solid ${palette.border.focus}`,
            outlineOffset: 0,
            zIndex: 1,
          },
        },
      }
    }}
  >
    {options.map((option) => (
      <ToggleButton
        key={option.value}
        value={option.value}
        aria-keyshortcuts={option.shortcut}
      >
        {option.label}
      </ToggleButton>
    ))}
  </ToggleButtonGroup>
)
