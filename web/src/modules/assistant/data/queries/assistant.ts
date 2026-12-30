import { useMutation, useSuspenseQuery } from "@tanstack/react-query"
import { createServerFn } from "@tanstack/react-start"
import { CalendarsApi, SchoolsApi } from "@timecalendar/api-client"
import { z } from "zod"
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

const schoolIdSchema = z.string().trim().min(1).max(100)

const createAssistantCalendarSchema = z.object({
  url: z.string().trim().min(1).max(2048),
  name: z.string().trim().min(1).max(200),
  schoolId: z.string().trim().min(1).max(100).optional(),
  schoolName: z.string().trim().max(200).optional(),
})

/** Loads the school's assistant metadata on the server (keeps axios off the browser bundle). */
export const findAssistantSchoolFn = createServerFn({ method: "GET" })
  .validator(schoolIdSchema)
  .handler(async ({ data: schoolId }) => {
    const { data } = await createApiInstance(SchoolsApi).findSchool(schoolId)
    return toAssistantSchool(data)
  })

/** Creates the calendar on the server from the iCal URL found by the assistant. */
export const createAssistantCalendarFn = createServerFn({ method: "POST" })
  .validator(createAssistantCalendarSchema)
  .handler(async ({ data }) => {
    const { data: created } = await createApiInstance(
      CalendarsApi,
    ).createCalendar(
      toCreateCalendarDto({
        url: data.url,
        name: data.name,
        schoolId: data.schoolId,
        schoolName: data.schoolName,
      }),
      { timeout: IMPORT_TIMEOUT_MS },
    )
    return toCreatedCalendar(created)
  })

export const assistantQueryKeys = {
  school: (schoolId: string) => ["assistant", "schools", schoolId] as const,
}

/** The school the app opened the assistant for, with its assistant slugs. */
export const useAssistantSchool = (schoolId: string) =>
  useSuspenseQuery({
    queryKey: assistantQueryKeys.school(schoolId),
    queryFn: () => findAssistantSchoolFn({ data: schoolId }),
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
      createAssistantCalendarFn({ data: calendar }),
    onSuccess: async (calendar) => {
      await onSuccess?.(calendar)
    },
  })
