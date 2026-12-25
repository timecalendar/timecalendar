import type { AssistantStepContent } from "@/modules/assistant/types/StepContent"
import screen from "@timecalendar/client-core/pictures/screen-ade-share.png"
import share from "@timecalendar/client-core/pictures/ade-share.png"
import copy from "@timecalendar/client-core/pictures/ade-copy.png"

const adeShareAssistant: AssistantStepContent = {
  name: "ade-share",
  steps: [
    {
      title: "steps.adeShare.selectGroups.title",
      description: "steps.adeShare.selectGroups.description",
      image: screen,
      legend: "steps.adeShare.selectGroups.legend",
    },
    {
      title: "steps.adeShare.share.title",
      description: "steps.adeShare.share.description",
      image: share,
      legend: "steps.adeShare.share.legend",
    },
    {
      title: "steps.adeShare.copyLink.title",
      description: "steps.adeShare.copyLink.description",
      image: copy,
      legend: "steps.adeShare.copyLink.legend",
    },
  ],
}

export default adeShareAssistant
