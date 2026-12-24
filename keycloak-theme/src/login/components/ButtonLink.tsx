import Button from "@mui/material/Button"
import type { ReactNode } from "react"
import { useOnce } from "../lib/useOnce"

type ButtonLinkProps = {
  href: string
  secondary?: boolean
  onClick?: () => void
  children: ReactNode
}

export const ButtonLink = ({
  href,
  secondary,
  onClick,
  children,
}: ButtonLinkProps) => {
  const once = useOnce()
  return (
    <Button
      href={href}
      onClick={(event) => {
        once(event)
        onClick?.()
      }}
      variant={secondary ? "outlined" : "contained"}
      size="large"
      fullWidth
    >
      {children}
    </Button>
  )
}
