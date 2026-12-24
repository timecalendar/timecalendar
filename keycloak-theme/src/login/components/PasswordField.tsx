import VisibilityOffOutlinedIcon from "@mui/icons-material/VisibilityOffOutlined"
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined"
import IconButton from "@mui/material/IconButton"
import InputAdornment from "@mui/material/InputAdornment"
import { useState } from "react"
import type { I18n } from "../i18n"
import { Field, type FieldProps } from "./Field"

type PasswordFieldProps = Omit<FieldProps, "type" | "endAdornment"> & {
  i18n: I18n
}

export const PasswordField = ({ i18n, ...props }: PasswordFieldProps) => {
  const [visible, setVisible] = useState(false)
  return (
    <Field
      {...props}
      type={visible ? "text" : "password"}
      endAdornment={
        <InputAdornment position="end">
          <IconButton
            aria-label={i18n.msgStr(visible ? "hidePassword" : "showPassword")}
            aria-controls={props.id}
            onClick={() => setVisible(!visible)}
            edge="end"
            sx={{ width: 44, height: 44 }}
          >
            {visible ? (
              <VisibilityOffOutlinedIcon />
            ) : (
              <VisibilityOutlinedIcon />
            )}
          </IconButton>
        </InputAdornment>
      }
    />
  )
}
