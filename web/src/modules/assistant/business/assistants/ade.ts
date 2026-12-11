import type { AssistantStepContent } from "@/modules/assistant/types/StepContent"
import adeSelectGroupsImage from "@/modules/assistant/assets/images/ade/ade_schema.png"
import adeExportIconImage from "@/modules/assistant/assets/images/ade/export_icon.png"
import adeExportPopupImage from "@/modules/assistant/assets/images/ade/export_popup.png"
import adeExportUrlImage from "@/modules/assistant/assets/images/ade/export_url.png"

const adeAssistant: AssistantStepContent = {
  name: "ade",
  steps: [
    {
      title: "steps.ade.selectGroups.title",
      description: "steps.ade.selectGroups.description",
      image: adeSelectGroupsImage,
      legend: "steps.ade.selectGroups.legend",
    },
    {
      title: "steps.ade.export.title",
      description: "steps.ade.export.description",
      image: adeExportIconImage,
      legend: "steps.ade.export.legend",
    },
    {
      title: "steps.ade.configure.title",
      description: "steps.ade.configure.description",
      image: adeExportPopupImage,
      legend: "steps.ade.configure.legend",
    },
    {
      title: "steps.ade.copyUrl.title",
      description: "steps.ade.copyUrl.description",
      image: adeExportUrlImage,
      legend: "steps.ade.copyUrl.legend",
    },
  ],
}

export default adeAssistant
