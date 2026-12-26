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

export interface FormSheet {
  /** Null when no form is open, or when its event cannot repeat. */
  repeat: FormRepeat | null
  /** The form has something to lose: the whole sheet cannot be swiped away. */
  isLocked: boolean
  /** The form adds the event: nothing can change it any more. */
  isSaving: boolean
}

interface FormSheetStore {
  read: () => FormSheet
  write: (sheet: FormSheet) => void
  subscribe: (onChange: () => void) => () => void
}

const NOTHING: FormSheet = { repeat: null, isLocked: false, isSaving: false }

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
export function useShareFormSheet({ repeat, isLocked, isSaving }: FormSheet) {
  const { write } = useContext(FormSheetContext)
  useEffect(
    () => write({ repeat, isLocked, isSaving }),
    [write, repeat, isLocked, isSaving],
  )
  // Apart: between two values the page would see none, and close.
  useEffect(() => () => write(NOTHING), [write])
}

/** What the page shows is `sheet`. `read` gives what is there now, to a press or an effect. */
export function useFormSheet() {
  const { read, subscribe } = useContext(FormSheetContext)
  return { sheet: useSyncExternalStore(subscribe, read), read }
}

export function useIsSheetLocked(): boolean {
  const { read, subscribe } = useContext(FormSheetContext)
  return useSyncExternalStore(subscribe, () => read().isLocked)
}
