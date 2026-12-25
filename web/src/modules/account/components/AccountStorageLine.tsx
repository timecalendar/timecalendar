import Link from "@mui/material/Link"
import type { ReactNode } from "react"
import { useStorageLine } from "../business/useStorageLine"
import { useAccount, useAccountSheet } from "../data/accountContext"

export type AccountStorageLineProps = {
  /** The line of a browser without an account. */
  children: ReactNode
}

/** Where the data is saved. Signed in, it leads to the account. */
export function AccountStorageLine({ children }: AccountStorageLineProps) {
  const { state } = useAccount()
  const sheet = useAccountSheet()
  const line = useStorageLine(state)
  if (line === null) return children
  return (
    <Link
      component="button"
      type="button"
      variant="inherit"
      color="inherit"
      onClick={sheet.open}
      sx={{ textAlign: "left" }}
    >
      {line}
    </Link>
  )
}
