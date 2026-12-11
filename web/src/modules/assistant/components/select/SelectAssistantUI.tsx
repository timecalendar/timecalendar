import Button from "@mui/material/Button"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import adeImage from "@/modules/assistant/assets/images/select/ade.png"
import celcatImage from "@/modules/assistant/assets/images/select/celcat.png"
import hplanningImage from "@/modules/assistant/assets/images/select/hplanning.png"
import AssistantLayoutUI from "@/modules/assistant/components/AssistantLayoutUI"
import AssistantCardUI from "@/modules/assistant/components/select/AssistantCardUI"

type SelectAssistantUIProps = {
  onBack: () => void
  onAddIcalUrl: () => void
}

/** The software picker: one card per supported timetable software. */
const SelectAssistantUI = ({
  onBack,
  onAddIcalUrl,
}: SelectAssistantUIProps) => (
  <AssistantLayoutUI>
    <Stack spacing={5} sx={{ my: 8 }}>
      <Typography variant="h2" component="h1">
        Sélectionnez le logiciel d&apos;emploi du temps de votre établissement
      </Typography>
      <Typography sx={{ color: "text.secondary" }}>
        Pour importer votre emploi du temps, sélectionnez le logiciel de votre
        établissement.
      </Typography>
      <Stack spacing={3}>
        <AssistantCardUI title="ADE" name="ade" image={adeImage} />
        <AssistantCardUI
          title="Hyperplanning"
          name="hplanning"
          image={hplanningImage}
        />
        <AssistantCardUI title="Celcat" name="celcat" image={celcatImage} />
        <AssistantCardUI title="Autre / Je ne sais pas" name="generic" />
      </Stack>
      <Stack
        direction="row"
        spacing={2}
        sx={{ justifyContent: "space-between" }}
      >
        <Button variant="text" onClick={onBack}>
          Retour
        </Button>
        <Button variant="outlined" onClick={onAddIcalUrl}>
          Ajouter une URL ICal
        </Button>
      </Stack>
    </Stack>
  </AssistantLayoutUI>
)

export default SelectAssistantUI
