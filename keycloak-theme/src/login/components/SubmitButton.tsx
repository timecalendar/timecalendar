import Button from "@mui/material/Button"
import type { ReactNode } from "react"

type SubmitButtonProps = {
  /** Keycloak reads which button was pressed from its name and value. */
  name?: string
  value?: string
  secondary?: boolean
  children: ReactNode
}

export const SubmitButton = ({
  name,
  value,
  secondary,
  children,
}: SubmitButtonProps) => (
  <Button
    type="submit"
    name={name}
    value={value}
    variant={secondary ? "outlined" : "contained"}
    size="large"
    fullWidth
  >
    {children}
  </Button>
)
