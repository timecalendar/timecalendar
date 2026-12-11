import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"
import {
  EMPTY_WORKSPACE,
  WORKSPACE_STORAGE_KEY,
  createWorkspaceStore,
  type WorkspaceState,
  type WorkspaceStore,
} from "../store/calendarStore"

const WorkspaceContext = createContext<WorkspaceStore | null>(null)

/** One workspace store for the page, kept in sync with other open tabs. */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => createWorkspaceStore())

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === WORKSPACE_STORAGE_KEY) store.reload()
    }
    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
  }, [store])

  return (
    <WorkspaceContext.Provider value={store}>
      {children}
    </WorkspaceContext.Provider>
  )
}

export function useWorkspaceStore(): WorkspaceStore {
  const store = useContext(WorkspaceContext)
  if (!store) throw new Error("useWorkspaceStore needs a WorkspaceProvider")
  return store
}

const serverSnapshot = () => EMPTY_WORKSPACE

/** The current workspace state; re-renders on every change. */
export function useWorkspace(): [WorkspaceState, WorkspaceStore] {
  const store = useWorkspaceStore()
  const state = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    serverSnapshot,
  )
  return [state, store]
}
