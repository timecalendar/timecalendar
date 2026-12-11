import { useNavigate } from "@tanstack/react-router"
import { useEffect } from "react"
import {
  DEFAULT_ASSISTANT_NAME,
  resolveSchoolAssistantName,
} from "@/modules/assistant/business/assistantName"
import { useAssistantSchool } from "@/modules/assistant/data/queries/assistant"
import { useAssistantStore } from "@/modules/assistant/store/assistantStore"
import type { AssistantStartParams } from "@/modules/assistant/types/AssistantStartParams"

/** Replaces the start page with the assistant, so "back" leaves the assistant. */
const useOpenAssistant = () => {
  const navigate = useNavigate()
  return (assistantName: string) =>
    navigate({
      to: "/assistants/$assistantName",
      params: { assistantName },
      replace: true,
    })
}

/**
 * Starts the session for the school the app opened the assistant for, then
 * opens the school's assistant (or its fallback). Suspends while the school loads.
 */
export const useStartSchoolAssistant = (
  schoolId: string,
  fallback: AssistantStartParams["fallback"],
) => {
  const { data: school } = useAssistantSchool(schoolId)
  const startWithSchool = useAssistantStore((state) => state.startWithSchool)
  const openAssistant = useOpenAssistant()
  const assistantName = resolveSchoolAssistantName(school, fallback)

  useEffect(() => {
    startWithSchool(school)
    void openAssistant(assistantName)
    // Runs once per resolved school: the WebView opens the assistant once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [school, assistantName])
}

/** Starts a session for a school the student typed, then opens the chosen assistant. */
export const useStartManualAssistant = ({
  schoolName,
  gradeName,
  assistant,
}: Omit<AssistantStartParams, "schoolId" | "fallback">) => {
  const startWithoutSchool = useAssistantStore(
    (state) => state.startWithoutSchool,
  )
  const openAssistant = useOpenAssistant()

  useEffect(() => {
    startWithoutSchool({ schoolName, gradeName })
    void openAssistant(assistant ?? DEFAULT_ASSISTANT_NAME)
    // Runs once when the WebView opens the assistant.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}
