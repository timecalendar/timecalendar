import { useEffect, useMemo } from "react"
import { toast } from "sonner"
import { usePageVisit } from "./pageVisit"
import { ensureToasterMounted } from "./toastMount"

type Message = Parameters<typeof toast>

/**
 * The messages at the foot of the page. One that comes after the visit is over
 * is not shown: it can hold a name that the next person must not read.
 */
export function useToast() {
  const visit = usePageVisit()
  useEffect(() => {
    ensureToasterMounted()
  }, [])
  return useMemo(() => {
    const show =
      (kind?: "success" | "error") =>
      (...message: Message) => {
        if (visit.isOver) return
        ensureToasterMounted()
        if (kind) toast[kind](...message)
        else toast(...message)
      }
    return Object.assign(show(), {
      success: show("success"),
      error: show("error"),
    })
  }, [visit])
}
