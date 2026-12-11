import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import AssistantLayoutUI from "@/modules/assistant/components/AssistantLayoutUI"
import type { StepContent } from "@/modules/assistant/types/StepContent"

type Props = {
  steps: StepContent[]
  stepIndex: number
  onNext: () => void
  onPrevious: () => void
}

const AssistantStepUI = ({ steps, stepIndex, onNext, onPrevious }: Props) => {
  const step = steps[stepIndex]
  if (!step) return null
  const { image, legend, title, description } = step

  return (
    <AssistantLayoutUI image={image} legend={legend}>
      <Box
        sx={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          py: 8,
        }}
      >
        <Stack spacing={8} sx={{ width: "100%" }}>
          <Stack spacing={1}>
            <Typography
              variant="label"
              component="p"
              sx={{ color: "accent.fg" }}
            >
              Étape {stepIndex + 1} / {steps.length}
            </Typography>
            <Typography variant="h2" component="h2">
              {title}
            </Typography>
          </Stack>
          <Typography
            component="div"
            sx={{
              color: "text.secondary",
              "& p": { m: 0, mb: 3 },
              "& strong": { color: "text.primary" },
            }}
          >
            {description}
          </Typography>
          {(image || legend) && (
            <Box sx={{ display: { md: "none" } }}>
              {image ? (
                <Box
                  component="img"
                  src={image}
                  alt=""
                  sx={{
                    display: "block",
                    width: "100%",
                    height: "auto",
                    borderRadius: "12px",
                    border: 1,
                    borderColor: "border.default",
                  }}
                />
              ) : null}
              {legend ? (
                <Typography
                  component="div"
                  variant="body2"
                  sx={{ mt: 4, textAlign: "center", color: "text.primary" }}
                >
                  {legend}
                </Typography>
              ) : null}
            </Box>
          )}
          <Stack
            direction="row"
            spacing={4}
            sx={{ justifyContent: "flex-end" }}
          >
            <Button onClick={onPrevious} variant="outlined">
              Retour
            </Button>
            <Button onClick={onNext} variant="contained">
              Suivant
            </Button>
          </Stack>
        </Stack>
      </Box>
    </AssistantLayoutUI>
  )
}

export default AssistantStepUI
