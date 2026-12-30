import { getApiErrorMessage } from "./error-message"
import { ensureToasterMounted } from "./toastMount"

export const toastApiError = (error: unknown) => {
  const errorObj = error as Record<string, unknown> | null
  if (errorObj?.message === "canceled") return
  ensureToasterMounted()
  void import("sonner")
    .then(({ toast }) => {
      toast.error(getApiErrorMessage(error))
    })
    .catch(() => undefined)
}
