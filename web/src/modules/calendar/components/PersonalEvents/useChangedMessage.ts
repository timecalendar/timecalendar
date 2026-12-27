import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { useToast } from "@/lib/useToast"
import type { EventSelection } from "../../business/useEventSelection"
import { useWorkspaceStore } from "../../store/calendarStore"

/**
 * Says why the details closed by themselves, when their event can still be opened. Not
 * after another message about it: `isAlone` says whether none comes.
 */
export function useChangedMessage(
  { hasChanged, session }: Pick<EventSelection, "hasChanged" | "session">,
  isAlone: () => boolean,
) {
  const { t } = useTranslation("calendar")
  const toast = useToast()
  const failure = useWorkspaceStore((state) => state.failure)
  /** The last failure before these details were opened. */
  const before = useRef(failure)
  useEffect(() => {
    before.current = useWorkspaceStore.getState().failure
  }, [session])

  const say = () => {
    const isTold =
      failure !== before.current && failure?.reason === "eventChanged"
    if (!isTold && isAlone()) toast(t("personalEvents.changedElsewhere"))
  }
  const latest = useRef(say)
  useEffect(() => {
    latest.current = say
  })
  useEffect(() => {
    if (hasChanged) latest.current()
  }, [hasChanged])
}
