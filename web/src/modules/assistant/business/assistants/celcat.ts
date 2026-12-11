import type { AssistantStepContent } from "@/modules/assistant/types/StepContent"
import exportIcal from "@/modules/assistant/assets/images/celcat/export_ical.png"
import selectGroups from "@/modules/assistant/assets/images/celcat/select_groups.png"
import selectWeeks from "@/modules/assistant/assets/images/celcat/select_weeks.png"

const celcatAssistant: AssistantStepContent = {
  name: "celcat",
  steps: [
    {
      title: "steps.celcat.selectGroup.title",
      description: "steps.celcat.selectGroup.description",
      image: selectGroups,
      legend: "steps.celcat.selectGroup.legend",
    },
    {
      title: "steps.celcat.selectWeeks.title",
      description: "steps.celcat.selectWeeks.description",
      image: selectWeeks,
      legend: "steps.celcat.selectWeeks.legend",
    },
    {
      title: "steps.celcat.copyIcs.title",
      image: exportIcal,
      description: "steps.celcat.copyIcs.description",
      legend: "steps.celcat.copyIcs.legend",
    },
  ],
}

export default celcatAssistant
