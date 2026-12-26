import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { Trans, useTranslation } from "react-i18next"

export type GuideStepWithLegend =
  | "steps.ade.selectGroups"
  | "steps.ade.export"
  | "steps.ade.configure"
  | "steps.ade.copyUrl"
  | "steps.adeShare.selectGroups"
  | "steps.adeShare.share"
  | "steps.adeShare.copyLink"
  | "steps.celcatMail.request"
  | "steps.celcatMail.copyLink"
  | "steps.celcat.selectGroup"
  | "steps.celcat.selectWeeks"
  | "steps.celcat.copyIcs"
  | "steps.hplanning.export"
  | "steps.hplanning.configure"
  | "steps.generic.show"

export type GuideStepKey =
  | GuideStepWithLegend
  | "steps.generic.export"
  | "steps.generic.copyUrl"

export type GuideStep =
  | {
      key: GuideStepWithLegend
      image: string
      hasLegend: true
    }
  | {
      key: "steps.generic.export" | "steps.generic.copyUrl"
      image?: undefined
      hasLegend?: false
    }

const TRANS_COMPONENTS = {
  p: (
    <Typography
      component="p"
      sx={{ color: "text.secondary", lineHeight: 1.65, "& + p": { mt: 1.5 } }}
    />
  ),
  strong: (
    <Box component="strong" sx={{ color: "text.primary", fontWeight: 700 }} />
  ),
}

type GuideStepsListUIProps = {
  steps: readonly GuideStep[]
  lightPlate: string
  darkPlate: string
}

/** Ordered step-by-step instructions with colored visual plates for a timetable provider. */
export function GuideStepsListUI({
  steps,
  lightPlate,
  darkPlate,
}: GuideStepsListUIProps) {
  const { t } = useTranslation("assistant")

  return (
    <Stack
      component="ol"
      spacing={{ xs: 8, md: 10 }}
      sx={{ m: 0, p: 0, listStyle: "none" }}
    >
      {steps.map((step, index) => (
        <Box
          component="li"
          key={step.key}
          sx={{
            pt: index === 0 ? 0 : { xs: 8, md: 10 },
            borderTop: index === 0 ? 0 : 1,
            borderColor: "border.subtle",
            display: "grid",
            gridTemplateColumns: step.image
              ? { xs: "1fr", md: "0.9fr 1.1fr" }
              : "1fr",
            gap: { xs: 5, md: 8 },
            alignItems: "center",
          }}
        >
          <Stack spacing={2.5} sx={{ maxWidth: 520 }}>
            <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
              <Box
                aria-hidden
                sx={{
                  width: 40,
                  height: 40,
                  borderRadius: "12px",
                  backgroundColor: "accent.subtle",
                  color: "accent.fg",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 800,
                  fontSize: "0.95rem",
                  flexShrink: 0,
                }}
              >
                {index + 1}
              </Box>
              <Typography
                variant="caption"
                sx={{ color: "text.secondary", fontWeight: 700 }}
              >
                {t("guides.stepLabel", { number: index + 1 })}
              </Typography>
            </Stack>

            <Typography
              variant="h2"
              component="h2"
              sx={{
                fontSize: { xs: "1.5rem", md: "1.85rem" },
                lineHeight: 1.15,
                letterSpacing: "-0.025em",
              }}
            >
              {t(`${step.key}.title`)}
            </Typography>

            <Box sx={{ color: "text.secondary", lineHeight: 1.65 }}>
              <Trans
                t={t}
                i18nKey={`${step.key}.description`}
                components={TRANS_COMPONENTS}
              />
            </Box>
          </Stack>

          {step.hasLegend && (
            <Box
              sx={(theme) => ({
                borderRadius: "24px",
                backgroundColor: lightPlate,
                p: { xs: 3, sm: 4 },
                ...theme.applyStyles("dark", { backgroundColor: darkPlate }),
              })}
            >
              <Box
                sx={{
                  borderRadius: "14px",
                  overflow: "hidden",
                  border: 1,
                  borderColor: "border.default",
                  backgroundColor: "#FFFFFF",
                  boxShadow:
                    "0 2px 6px rgba(28, 27, 25, 0.08), 0 14px 28px -12px rgba(28, 27, 25, 0.24)",
                }}
              >
                <Box
                  component="img"
                  src={step.image}
                  alt={t(`${step.key}.title`)}
                  loading="lazy"
                  sx={{ display: "block", width: "100%", height: "auto" }}
                />
              </Box>
              <Typography
                variant="caption"
                component="p"
                sx={(theme) => ({
                  mt: 2,
                  px: 0.5,
                  fontWeight: 600,
                  color: "#1C1B19",
                  ...theme.applyStyles("dark", { color: "#EDEDEC" }),
                })}
              >
                <Trans
                  t={t}
                  i18nKey={`${step.key}.legend`}
                  components={{
                    strong: <Box component="strong" sx={{ fontWeight: 800 }} />,
                  }}
                />
              </Typography>
            </Box>
          )}
        </Box>
      ))}
    </Stack>
  )
}
