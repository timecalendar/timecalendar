import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import Box from "@mui/material/Box"
import Card from "@mui/material/Card"
import CardActionArea from "@mui/material/CardActionArea"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { Link } from "@tanstack/react-router"

type AssistantCardUIProps = {
  title: string
  name: string
  image?: string
}

/** A timetable software the student can pick, linking to its assistant. */
const AssistantCardUI = ({ title, name, image }: AssistantCardUIProps) => (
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

export default AssistantCardUI
