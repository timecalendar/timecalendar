import { toast } from "sonner"

/** Copies `value` and confirms with a toast naming `label`. */
export async function copyToClipboard(value: string, label: string) {
  try {
    await navigator.clipboard.writeText(value)
    toast.success(`${label} copiée`)
  } catch {
    toast.error("Impossible de copier dans le presse-papiers")
  }
}
