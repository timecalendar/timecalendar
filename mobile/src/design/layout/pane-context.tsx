import { createContext, type ReactNode, useContext } from "react"

export type PanePresentation = "screen" | "pane"
export type PaneRole = "standalone" | "main" | "companion" | "sidebar"

export type PaneContextValue = {
  readonly presentation: PanePresentation
  readonly role: PaneRole
  readonly onClose?: (() => void) | undefined
  /** Leading chrome injected by the workspace shell (e.g. collapsed-sidebar toggle). */
  readonly leadingAccessory?: ReactNode
  /** Whether a nested PaneHeader should draw its own close button (false when the shell bar owns it). */
  readonly showCloseInHeader?: boolean | undefined
}

const DEFAULT_PANE_CONTEXT: PaneContextValue = {
  presentation: "screen",
  role: "standalone",
  showCloseInHeader: true,
}

const PaneContext = createContext<PaneContextValue>(DEFAULT_PANE_CONTEXT)

export function PaneProvider({
  presentation,
  role,
  onClose,
  leadingAccessory,
  showCloseInHeader = true,
  children,
}: PaneContextValue & { children: ReactNode }) {
  return (
    <PaneContext.Provider
      value={{
        presentation,
        role,
        onClose,
        leadingAccessory,
        showCloseInHeader,
      }}
    >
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
