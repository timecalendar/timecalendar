import { useCallback, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

/**
 * Runs one action of a button at a time. An action that breaks says so, and the
 * button can be used again.
 */
export function useAction() {
  const { t } = useTranslation("common")
  const [isRunning, setIsRunning] = useState(false)
  const lock = useRef(false)

  const run = useCallback(
    async (action: () => Promise<void>) => {
      if (lock.current) return
      lock.current = true
      setIsRunning(true)
      try {
        await action()
      } catch {
        toast.error(t("error.dialogText"))
      } finally {
        lock.current = false
        setIsRunning(false)
      }
    },
    [t],
  )

  return { isRunning, run }
}
