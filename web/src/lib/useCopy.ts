import { useToast } from "./useToast"

/** Copies `value` and confirms (or reports the failure) with a message. */
export function useCopy() {
  const toast = useToast()
  return async (
    value: string,
    messages: { success: string; error: string },
  ) => {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(messages.success)
    } catch {
      toast.error(messages.error)
    }
  }
}
