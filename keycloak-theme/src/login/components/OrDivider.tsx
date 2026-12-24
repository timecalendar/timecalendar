import Divider from "@mui/material/Divider"
import type { I18n } from "../i18n"

export const OrDivider = ({ i18n }: { i18n: I18n }) => (
  <Divider sx={{ typography: "body2", color: "fg.muted" }}>
    {i18n.msgStr("tcOr")}
  </Divider>
)
