import Checkbox from "@mui/material/Checkbox"
import FormControlLabel from "@mui/material/FormControlLabel"
import type { I18n } from "../i18n"

/** Never ticked in advance: signing out every device is a choice (D07). */
export const SignOutOthers = ({ i18n }: { i18n: I18n }) => (
  <FormControlLabel
    control={<Checkbox name="logout-sessions" value="on" />}
    label={i18n.msgStr("tcSignOutOthers")}
    sx={{
      alignItems: "flex-start",
      "& .MuiFormControlLabel-label": { typography: "body2", pt: 2.5 },
    }}
  />
)
