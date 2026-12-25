import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { Trans, useTranslation } from "react-i18next"
import AssistantLayoutUI from "@/modules/assistant/components/AssistantLayoutUI"
import type { StepContent } from "@/modules/assistant/types/StepContent"

type Props = {
  steps: StepContent[]
  stepIndex: number
  onNext: () => void
  onPrevious: () => void
  /** Set when another screen has the same name. */
  onOtherScreen?: () => void
}

/** Tags a step's description or legend may hold. */
const richText = { p: <p />, strong: <strong /> }

const AssistantStepUI = ({
  steps,
  stepIndex,
  onNext,
  onPrevious,
  onOtherScreen,
}: Props) => {
  const { t } = useTranslation("assistant")
  const step = steps[stepIndex]
  if (!step) return null
  const { image, title, description } = step
  const legend = step.legend && (
    <Trans t={t} i18nKey={step.legend} components={richText} />
  )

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
              {t("step.progress", {
                current: stepIndex + 1,
                total: steps.length,
              })}
            </Typography>
            <Typography variant="h2" component="h2">
              {t(title)}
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
            <Trans t={t} i18nKey={description} components={richText} />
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
          {onOtherScreen && (
            <Button
              onClick={onOtherScreen}
              variant="text"
              // The words start where those above do.
              sx={{ alignSelf: "flex-start", px: 0 }}
            >
              {t("step.otherScreen")}
            </Button>
          )}
          <Stack
            direction="row"
            spacing={4}
            sx={{ justifyContent: "flex-end" }}
          >
            <Button onClick={onPrevious} variant="outlined">
              {t("step.back")}
            </Button>
            <Button onClick={onNext} variant="contained">
              {t("step.next")}
            </Button>
          </Stack>
        </Stack>
      </Box>
    </AssistantLayoutUI>
  )
}

export default AssistantStepUI
