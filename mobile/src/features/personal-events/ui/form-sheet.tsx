import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react"

import type { FormRepeat } from "./repeat/use-form-repeat"

// The form of an event and the page "Personnaliser" are two screens of one sheet. What is
// picked stays in the form: the page reads it here and gives its answer to the same
// functions, so nothing is kept in two places.

interface FormSheet {
  /** Null when no form is open, or when its event cannot repeat. */
  repeat: FormRepeat | null
  /** The form has something to lose: the whole sheet cannot be swiped away. */
  isLocked: boolean
}

interface FormSheetStore {
  read: () => FormSheet
  write: (sheet: FormSheet) => void
  subscribe: (onChange: () => void) => () => void
}

const NOTHING: FormSheet = { repeat: null, isLocked: false }

function createFormSheetStore(): FormSheetStore {
  let sheet = NOTHING
  const listeners = new Set<() => void>()
  return {
    read: () => sheet,
    write: (next) => {
      sheet = next
      for (const onChange of listeners) onChange()
    },
    subscribe: (onChange) => {
      listeners.add(onChange)
      return () => listeners.delete(onChange)
    },
  }
}

const FormSheetContext = createContext(createFormSheetStore())

export function FormSheetProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createFormSheetStore)
  return (
    <FormSheetContext.Provider value={store}>
      {children}
    </FormSheetContext.Provider>
  )
}

/** The form says what its sheet needs, for as long as it is there. */
export function useShareFormSheet(
  repeat: FormRepeat | null,
  isLocked: boolean,
) {
  const { write } = useContext(FormSheetContext)
  useEffect(() => write({ repeat, isLocked }), [write, repeat, isLocked])
  // Apart: between two values the page would see none, and close.
  useEffect(() => () => write(NOTHING), [write])
}

export function useSharedRepeat(): FormRepeat | null {
  const { read, subscribe } = useContext(FormSheetContext)
  return useSyncExternalStore(subscribe, () => read().repeat)
}

export function useIsSheetLocked(): boolean {
  const { read, subscribe } = useContext(FormSheetContext)
  return useSyncExternalStore(subscribe, () => read().isLocked)
}
