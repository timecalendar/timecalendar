import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import PaletteOutlined from "@mui/icons-material/PaletteOutlined"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { eventColorVars, eventVarsSx } from "../../business/eventStyle"

export type CustomizeSubjectButtonUIProps = {
  color: string
  onClick: () => void
}

/** Opens the subject editor (colour, name, emoji, note of every session). */
export function CustomizeSubjectButtonUI({
  color,
  onClick,
}: CustomizeSubjectButtonUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <ButtonBase
      onClick={onClick}
      style={eventColorVars(color)}
      sx={[
        eventVarsSx,
        (theme) => {
          const { palette } = theme.vars ?? theme
          return {
            display: "flex",
            alignItems: "center",
            gap: 2.5,
            width: "100%",
            textAlign: "left",
            px: 3,
            py: 2,
            borderRadius: `${theme.design.radius.md}px`,
            border: `1px solid ${palette.border.default}`,
            bgcolor: palette.bg.sunken,
            "&:hover": { bgcolor: palette.bg.surface },
            "&.Mui-focusVisible": {
              outline: `2px solid ${palette.border.focus}`,
              outlineOffset: 2,
            },
          }
        },
      ]}
    >
      <PaletteOutlined
        aria-hidden
        sx={{ fontSize: 18, color: "var(--ev-accent)" }}
      />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 700 }}>
          {t("details.customize")}
        </Typography>
        <Typography
          variant="caption"
          sx={{
            color: "text.secondary",
            display: "block",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {t("details.customizeHint")}
        </Typography>
      </Box>
      <ChevronRightRounded
        aria-hidden
        sx={{ fontSize: 18, color: "text.secondary" }}
      />
    </ButtonBase>
  )
}
