import { toast } from "sonner"

/** Copies `value` and confirms (or reports the failure) with a toast. */
export async function copyToClipboard(
  value: string,
  messages: { success: string; error: string },
) {
  try {
    await navigator.clipboard.writeText(value)
    toast.success(messages.success)
  } catch {
    toast.error(messages.error)
  }
}
