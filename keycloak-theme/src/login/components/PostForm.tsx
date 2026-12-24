import Stack from "@mui/material/Stack"
import type { ReactNode } from "react"
import { useOnce } from "../lib/useOnce"

type PostFormProps = {
  action: string
  onSubmit?: (data: FormData) => void
  children: ReactNode
}

/**
 * Keycloak answers a form with the next page. `noValidate`: the messages of the
 * browser come in the language of the phone, which may not be the one here.
 */
export const PostForm = ({ action, onSubmit, children }: PostFormProps) => {
  const once = useOnce()
  return (
    <Stack
      component="form"
      method="post"
      action={action}
      noValidate
      useFlexGap
      spacing={5}
      onSubmit={(event) => {
        once(event)
        onSubmit?.(new FormData(event.currentTarget))
      }}
    >
      {children}
    </Stack>
  )
}
