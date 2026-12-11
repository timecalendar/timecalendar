import { useRouter } from "@tanstack/react-router"
import { useEndAssistant } from "@/modules/assistant/business/useEndAssistant"
import SelectAssistantUI from "@/modules/assistant/components/select/SelectAssistantUI"

/** The software picker; "Ajouter une URL ICal" hands over to the app's own form. */
const SelectAssistant = () => {
  const router = useRouter()
  const endAssistant = useEndAssistant()

  return (
    <SelectAssistantUI
      onBack={() => router.history.back()}
      onAddIcalUrl={endAssistant}
    />
  )
}

export default SelectAssistant
