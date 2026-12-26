import type { AssistantStepContent } from "@/modules/assistant/types/StepContent"
import celcatMail from "@timecalendar/client-core/pictures/celcat-mail.png"

const celcatMailAssistant: AssistantStepContent = {
  name: "celcat-mail",
  steps: [
    {
      title: "steps.celcatMail.request.title",
      description: "steps.celcatMail.request.description",
      image: celcatMail,
      legend: "steps.celcatMail.request.legend",
    },
    {
      title: "steps.celcatMail.copyLink.title",
      description: "steps.celcatMail.copyLink.description",
      image: celcatMail,
      legend: "steps.celcatMail.copyLink.legend",
    },
  ],
}

export default celcatMailAssistant
