import type { AssistantStepContent } from "@/modules/assistant/types/StepContent"
import hplanningExportIcon from "@/modules/assistant/assets/images/hplanning/export_icon.png"
import hplanningExportPopup from "@/modules/assistant/assets/images/hplanning/export_popup.png"

const hplanningAssistant: AssistantStepContent = {
  name: "hplanning",
  steps: [
    {
      title: "steps.hplanning.export.title",
      description: "steps.hplanning.export.description",
      image: hplanningExportIcon,
      legend: "steps.hplanning.export.legend",
    },
    {
      title: "steps.hplanning.configure.title",
      description: "steps.hplanning.configure.description",
      image: hplanningExportPopup,
      legend: "steps.hplanning.configure.legend",
    },
  ],
}

export default hplanningAssistant
