import { createContext, type ReactNode, useContext } from "react"

export type PanePresentation = "screen" | "pane"
export type PaneRole = "standalone" | "main" | "companion" | "sidebar"

export type PaneContextValue = {
  readonly presentation: PanePresentation
  readonly role: PaneRole
  readonly onClose?: (() => void) | undefined
}

const DEFAULT_PANE_CONTEXT: PaneContextValue = {
  presentation: "screen",
  role: "standalone",
}

const PaneContext = createContext<PaneContextValue>(DEFAULT_PANE_CONTEXT)

export function PaneProvider({
  presentation,
  role,
  onClose,
  children,
}: PaneContextValue & { children: ReactNode }) {
  return (
    <PaneContext.Provider value={{ presentation, role, onClose }}>
      {children}
    </PaneContext.Provider>
  )
}

export function usePaneContext(): PaneContextValue {
  return useContext(PaneContext)
}

export function useIsPane(): boolean {
  return useContext(PaneContext).presentation === "pane"
}
