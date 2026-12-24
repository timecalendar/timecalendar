import Alert from "@mui/material/Alert"
import type { ReactNode } from "react"

type PageNoticeProps = {
  id?: string
  type: "success" | "warning" | "error" | "info"
  children: ReactNode
}

export const PageNotice = ({ id, type, children }: PageNoticeProps) => (
  <Alert
    id={id}
    severity={type}
    role={type === "error" ? "alert" : "status"}
    sx={{ typography: "body2", alignItems: "flex-start" }}
  >
    {children}
  </Alert>
)
