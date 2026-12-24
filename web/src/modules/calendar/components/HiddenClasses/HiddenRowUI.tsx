import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { eventColorVars, eventVarsSx } from "../../business/eventStyle"

export type HiddenRowUIProps = {
  title: string
  /** When it is, or how many classes have this name. */
  detail: string
  /** An opaque `#RRGGBB` hex; none for a class no longer in the timetable. */
  color?: string
  /** No longer in the timetable: showing it changes nothing for now. */
  isGone?: boolean
  onShow: () => void
}

/** One hidden class, or one hidden name, and the button that shows it again. */
export function HiddenRowUI({
  title,
  detail,
  color,
  isGone = false,
  onShow,
}: HiddenRowUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <Box
      component="li"
      style={color ? eventColorVars(color) : undefined}
      sx={[
        color ? eventVarsSx : {},
        (theme) => {
          const { palette } = theme.vars ?? theme
          return {
            display: "flex",
            alignItems: "center",
            gap: 3,
            px: 3,
            py: 2,
            borderRadius: `${theme.design.radius.md}px`,
            border: `1px solid ${palette.border.default}`,
            bgcolor: palette.bg.surface,
          }
        },
      ]}
    >
      <Box
        aria-hidden
        sx={{
          width: 12,
          height: 12,
          borderRadius: "50%",
          flexShrink: 0,
          border: "1px solid",
          borderColor: color ? "transparent" : "border.strong",
          backgroundColor: color ? "var(--ev-accent)" : "transparent",
        }}
      />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography
          variant="body2"
          sx={{ fontWeight: 700, overflowWrap: "anywhere" }}
        >
          {title}
        </Typography>
        <Typography
          variant="caption"
          component="p"
          sx={{ color: "text.secondary", fontVariantNumeric: "tabular-nums" }}
        >
          {detail}
        </Typography>
      </Box>
      <AppButton
        size="small"
        variant="text"
        aria-label={
          isGone
            ? t("hiddenClasses.forgetLabel", { title, detail })
            : t("hiddenClasses.showLabel", { title, detail })
        }
        onClick={onShow}
        sx={{ flexShrink: 0 }}
      >
        {isGone ? t("hiddenClasses.forget") : t("hiddenClasses.show")}
      </AppButton>
    </Box>
  )
}
