import { useMutation, useSuspenseQuery } from "@tanstack/react-query"
import { CalendarsApi, SchoolsApi } from "@timecalendar/api-client"
import { createApiInstance, IMPORT_TIMEOUT_MS } from "@/lib/api"
import {
  toAssistantSchool,
  toCreateCalendarDto,
  toCreatedCalendar,
} from "@/modules/assistant/data/mappers/assistant"
import type {
  CreatedCalendar,
  NewAssistantCalendar,
} from "@/modules/assistant/types/NewAssistantCalendar"

export const assistantQueryKeys = {
  school: (schoolId: string) => ["assistant", "schools", schoolId] as const,
}

/** The school the app opened the assistant for, with its assistant slugs. */
export const useAssistantSchool = (schoolId: string) =>
  useSuspenseQuery({
    queryKey: assistantQueryKeys.school(schoolId),
    queryFn: () =>
      createApiInstance(SchoolsApi)
        .findSchool(schoolId)
        .then(({ data }) => data),
    select: toAssistantSchool,
  })

type CreateAssistantCalendarOptions = {
  onSuccess?: (calendar: CreatedCalendar) => Promise<void> | void
}

/** Creates the calendar from the iCal URL the assistant helped find. */
export const useCreateAssistantCalendar = ({
  onSuccess,
}: CreateAssistantCalendarOptions = {}) =>
  useMutation({
    mutationFn: (calendar: NewAssistantCalendar) =>
      createApiInstance(CalendarsApi)
        .createCalendar(toCreateCalendarDto(calendar), {
          timeout: IMPORT_TIMEOUT_MS,
        })
        .then(({ data }) => toCreatedCalendar(data)),
    onSuccess: async (calendar) => {
      await onSuccess?.(calendar)
    },
  })
