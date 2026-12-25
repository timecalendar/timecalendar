import { createContext } from "react"
import type { FailedImport } from "../LinkRecovery/failedImport"

/** Opens the recovery step in place of the form whose link failed. */
export const ImportFailedContext = createContext<
  (failed: FailedImport) => void
>(() => {})
