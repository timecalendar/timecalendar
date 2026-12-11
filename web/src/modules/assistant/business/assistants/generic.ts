import type { AssistantStepContent } from "@/modules/assistant/types/StepContent"
import showCalendar from "@/modules/assistant/assets/images/generic/show_calendar.png"

const genericAssistant: AssistantStepContent = {
  name: "generic",
  steps: [
    {
      title: "steps.generic.show.title",
      description: "steps.generic.show.description",
      image: showCalendar,
      legend: "steps.generic.show.legend",
    },
    {
      title: "steps.generic.export.title",
      description: "steps.generic.export.description",
    },
    {
      title: "steps.generic.copyUrl.title",
      description: "steps.generic.copyUrl.description",
    },
  ],
}

export default genericAssistant
