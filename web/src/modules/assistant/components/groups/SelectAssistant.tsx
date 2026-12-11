import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import Card from "@mui/material/Card"
import CardActionArea from "@mui/material/CardActionArea"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { Link, useRouter } from "@tanstack/react-router"
import { useContext } from "react"
import adeImage from "@/modules/assistant/assets/images/select/ade.png"
import celcatImage from "@/modules/assistant/assets/images/select/celcat.png"
import hplanningImage from "@/modules/assistant/assets/images/select/hplanning.png"
import AssistantLayout from "@/modules/assistant/components/AssistantLayout"
import { AssistantContext } from "@/modules/assistant/contexts/AssistantContext"

type AssistantCardProps = {
  title: string
  name: string
  image?: string
}

const AssistantCard = ({ title, name, image }: AssistantCardProps) => (
  <Card>
    <CardActionArea
      component={Link}
      to="/assistants/$assistantName"
      params={{ assistantName: name }}
      sx={{
        display: "flex",
        justifyContent: "flex-start",
        alignItems: "stretch",
      }}
    >
      {image ? (
        <Box
          component="img"
          src={image}
          alt=""
          width={130}
          height={98}
          sx={{
            display: "block",
            flexShrink: 0,
            width: 130,
            height: "auto",
            objectFit: "cover",
          }}
        />
      ) : null}
      <Stack
        direction="row"
        sx={{
          flex: 1,
          alignItems: "center",
          justifyContent: "space-between",
          px: 5,
          py: 4,
        }}
      >
        <Typography variant="title" component="h3">
          {title}
        </Typography>
        <ChevronRightRounded aria-hidden sx={{ color: "text.secondary" }} />
      </Stack>
    </CardActionArea>
  </Card>
)

const SelectAssistant = () => {
  const { endAssistant } = useContext(AssistantContext)
  const router = useRouter()

  return (
    <AssistantLayout>
      <Stack spacing={5} sx={{ my: 8 }}>
        <Typography variant="h2" component="h1">
          Sélectionnez le logiciel d&apos;emploi du temps de votre établissement
        </Typography>
        <Typography sx={{ color: "text.secondary" }}>
          Pour importer votre emploi du temps, sélectionnez le logiciel de votre
          établissement.
        </Typography>
        <Stack spacing={3}>
          <AssistantCard title="ADE" name="ade" image={adeImage} />
          <AssistantCard
            title="Hyperplanning"
            name="hplanning"
            image={hplanningImage}
          />
          <AssistantCard title="Celcat" name="celcat" image={celcatImage} />
          <AssistantCard title="Autre / Je ne sais pas" name="generic" />
        </Stack>
        <Stack
          direction="row"
          spacing={2}
          sx={{ justifyContent: "space-between" }}
        >
          <Button variant="text" onClick={() => router.history.back()}>
            Retour
          </Button>
          <Button variant="outlined" onClick={() => endAssistant()}>
            Ajouter une URL ICal
          </Button>
        </Stack>
      </Stack>
    </AssistantLayout>
  )
}

export default SelectAssistant
