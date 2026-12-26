import { use, useEffect, useRef } from "react"
import { FailedImportContext } from "./failedImport"

/** True once the student closed the dialog: what comes later is not for them. */
export function useIsGone() {
  const { isOpen } = use(FailedImportContext)
  const isGone = useRef(false)
  useEffect(() => {
    isGone.current = !isOpen
    return () => {
      isGone.current = true
    }
  }, [isOpen])
  return isGone
}
