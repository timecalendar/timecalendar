import { createContext, useContext } from "react"

/** What one person does on a page: it ends when somebody else may be there. */
export type PageVisit = { readonly isOver: boolean }

/** Without an account, a page only has one visit. */
export const PageVisitContext = createContext<PageVisit>({ isOver: false })

/**
 * The visit that a component belongs to. The object is changed when the visit
 * ends, so work that is still running can read `isOver` at any time.
 */
export const usePageVisit = () => useContext(PageVisitContext)
