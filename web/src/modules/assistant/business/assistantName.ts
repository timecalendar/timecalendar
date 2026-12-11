import type { AssistantSchool } from "@/modules/assistant/types/AssistantSchool"
import type { AssistantStartParams } from "@/modules/assistant/types/AssistantStartParams"

/** The assistant opened when the app does not name a school: its choice, else the generic one. */
export const DEFAULT_ASSISTANT_NAME = "generic"

/** The school's own assistant, or its fallback when the app asks for it and one exists. */
export const resolveSchoolAssistantName = (
  school: AssistantSchool,
  fallback: AssistantStartParams["fallback"],
) =>
  fallback && school.fallbackAssistantSlug
    ? school.fallbackAssistantSlug
    : school.assistantSlug
