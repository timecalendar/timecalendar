import type {
  CreateCalendarDto,
  CreateCalendarRepDto,
  SchoolForList,
} from "@timecalendar/api-client"
import { findStepAssistant } from "@/modules/assistant/business/assistantCatalog"
import type { AssistantSchool } from "@/modules/assistant/types/AssistantSchool"
import type {
  CreatedCalendar,
  NewAssistantCalendar,
} from "@/modules/assistant/types/NewAssistantCalendar"

export const toAssistantSchool = (dto: SchoolForList): AssistantSchool => ({
  id: dto.id,
  name: dto.name,
  // Schools with groups to pick, or an assistant of their own, have no such guide.
  assistantSlug: findStepAssistant(dto.exportGuide.providerSlug)
    ? dto.exportGuide.providerSlug
    : dto.assistant.slug,
  fallbackAssistantSlug: dto.fallbackAssistant?.slug,
})

export const toCreateCalendarDto = ({
  url,
  name,
  schoolId,
  schoolName,
}: NewAssistantCalendar): CreateCalendarDto => ({
  url,
  name,
  schoolId,
  schoolName,
  customData: null,
})

export const toCreatedCalendar = (
  dto: CreateCalendarRepDto,
): CreatedCalendar => ({ token: dto.token })
