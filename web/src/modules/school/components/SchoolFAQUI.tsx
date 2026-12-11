import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded"
import HelpOutlineRounded from "@mui/icons-material/HelpOutlineRounded"
import Accordion from "@mui/material/Accordion"
import AccordionDetails from "@mui/material/AccordionDetails"
import AccordionSummary from "@mui/material/AccordionSummary"
import MuiLink from "@mui/material/Link"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { SurfaceCard } from "@/design/components"
import { formatUniversityName } from "@/modules/school/business/school"
import { PageSection } from "@/modules/shared/components/ui/PageSection"

type SchoolFAQUIProps = {
  universityName: string
}

const FAQ_ITEMS = [
  "mobile",
  "groups",
  "free",
  "changes",
  "several",
  "offline",
] as const

export function SchoolFAQUI({ universityName }: SchoolFAQUIProps) {
  const { t, i18n } = useTranslation("school")
  const [openIndex, setOpenIndex] = useState<number | null>(null)

  const values = {
    school: universityName,
    university: formatUniversityName(universityName, i18n.language),
  }
  const faqs = FAQ_ITEMS.map((item) => ({
    question: t(`faq.items.${item}.question`, values),
    answer: t(`faq.items.${item}.answer`, values),
  }))

  return (
    <PageSection
      tone="sunken"
      maxWidth="md"
      icon={<HelpOutlineRounded />}
      header={{
        title: t("faq.title"),
        description: t("faq.description", { school: universityName }),
      }}
    >
      <Stack spacing={3}>
        {faqs.map((faq, index) => (
          <Accordion
            key={faq.question}
            expanded={openIndex === index}
            onChange={(_, expanded) => setOpenIndex(expanded ? index : null)}
          >
            <AccordionSummary
              expandIcon={<ExpandMoreRounded sx={{ color: "accent.fg" }} />}
            >
              <Typography variant="title" component="h3">
                {faq.question}
              </Typography>
            </AccordionSummary>
            <AccordionDetails>
              <Typography sx={{ color: "text.secondary" }}>
                {faq.answer}
              </Typography>
            </AccordionDetails>
          </Accordion>
        ))}
      </Stack>

      <SurfaceCard tone="accent" padding="lg" sx={{ mt: 12 }}>
        <Stack spacing={3} sx={{ alignItems: "center", textAlign: "center" }}>
          <HelpOutlineRounded
            aria-hidden
            sx={{ fontSize: 44, color: "accent.fg" }}
          />
          <Typography variant="h3" component="h3">
            {t("faq.more.title")}
          </Typography>
          <Typography sx={{ color: "text.secondary" }}>
            {t("faq.more.description")}
          </Typography>
          <MuiLink href="mailto:hello@timecalendar.app">
            {t("faq.more.contact")}
          </MuiLink>
        </Stack>
      </SurfaceCard>
    </PageSection>
  )
}
