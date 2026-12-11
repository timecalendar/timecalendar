import { toast } from "sonner"
import { getApiErrorMessage } from "./error-message"

export const toastApiError = (error: unknown) => {
  const errorObj = error as Record<string, unknown> | null
  if (errorObj?.message === "canceled") return
  toast.error(getApiErrorMessage(error))
}
