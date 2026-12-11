import { useNavigate } from "@tanstack/react-router"
import { useCreateAssistantCalendar } from "@/modules/assistant/data/queries/assistant"
import { useAssistantStore } from "@/modules/assistant/store/assistantStore"
import { postNativeMessage } from "@/modules/shared/helpers/post-native-message"

const DEFAULT_CALENDAR_NAME = "TimeCalendar"

/**
 * Creates the calendar of the current session from an iCal URL, hands its
 * token to the app and ends the assistant.
 */
export const useAssistantCalendarCreation = () => {
  const navigate = useNavigate()
  const school = useAssistantStore((state) => state.school)
  const schoolName = useAssistantStore((state) => state.schoolName)
  const gradeName = useAssistantStore((state) => state.gradeName)

  const mutation = useCreateAssistantCalendar({
    onSuccess: async ({ token }) => {
      postNativeMessage({ name: "calendarCreated", payload: { token } })
      await navigate({ to: "/assistants/end" })
    },
  })

  const createCalendar = (url: string) =>
    mutation.mutate({
      url,
      schoolId: school?.id,
      schoolName,
      name: gradeName || DEFAULT_CALENDAR_NAME,
    })

  return {
    createCalendar,
    isPending: mutation.isPending,
    error: mutation.error,
    reset: mutation.reset,
  }
}
