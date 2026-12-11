import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded"
import HelpOutlineRounded from "@mui/icons-material/HelpOutlineRounded"
import Accordion from "@mui/material/Accordion"
import AccordionDetails from "@mui/material/AccordionDetails"
import AccordionSummary from "@mui/material/AccordionSummary"
import MuiLink from "@mui/material/Link"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useState } from "react"
import { SurfaceCard } from "@/design/components"
import { formatUniversityName } from "@/modules/school/business/school"
import { PageSection } from "@/modules/shared/components/ui/PageSection"

type SchoolFAQUIProps = {
  universityName: string
}

type FAQItem = {
  question: string
  answer: string
}

export function SchoolFAQUI({ universityName }: SchoolFAQUIProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(null)

  const faqs: FAQItem[] = [
    {
      question: `Comment consulter mon emploi du temps ${universityName} sur mobile ?`,
      answer: `Avec TimeCalendar, choisissez simplement "${universityName}" dans l'app. Votre emploi du temps s'affiche automatiquement avec tous vos cours, TD et TP.`,
    },
    {
      question: "Puis-je voir mes cours, TD et TP dans l'application ?",
      answer:
        "Oui, TimeCalendar récupère vos différents groupes (cours magistraux, TD, TP) et les affiche clairement avec les horaires et salles correspondantes.",
    },
    {
      question: `Est-ce gratuit pour les étudiants de ${formatUniversityName(universityName)} ?`,
      answer:
        "Oui, l'application TimeCalendar est entièrement gratuite au téléchargement et à l'utilisation pour tous les étudiants.",
    },
    {
      question: `Et si ${formatUniversityName(universityName)} modifie mon emploi du temps ?`,
      answer:
        "L'emploi du temps se met à jour automatiquement en temps réel. Vous recevez même des notifications pour les changements importants.",
    },
    {
      question: "Puis-je ajouter plusieurs emplois du temps ?",
      answer:
        "Absolument ! Vous pouvez ajouter plusieurs groupes, options ou même d'autres universités si vous suivez des cours dans plusieurs établissements.",
    },
    {
      question: "L'application fonctionne-t-elle hors ligne ?",
      answer:
        "Oui, une fois vos cours synchronisés, vous pouvez consulter votre emploi du temps même sans connexion internet.",
    },
  ]

  return (
    <PageSection
      tone="sunken"
      maxWidth="md"
      icon={<HelpOutlineRounded />}
      header={{
        title: "Questions fréquentes",
        description: `Tout ce que vous devez savoir sur TimeCalendar pour ${universityName}`,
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
            Une autre question ?
          </Typography>
          <Typography sx={{ color: "text.secondary" }}>
            Besoin d&apos;aide ou d&apos;un renseignement ? Notre équipe est
            disponible pour vous répondre.
          </Typography>
          <MuiLink href="mailto:hello@timecalendar.app">
            Nous contacter →
          </MuiLink>
        </Stack>
      </SurfaceCard>
    </PageSection>
  )
}
