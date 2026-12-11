import Box from "@mui/material/Box"
import MuiLink from "@mui/material/Link"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { PropsWithChildren, ReactNode } from "react"
import { AppCTAs } from "@/modules/home/components/AppCTAs"
import { DocumentLayout } from "@/modules/shared/components/layouts/DocumentLayout"

export type PrivacyPolicyLanguage = "fr" | "en"

export const PRIVACY_POLICY_PATHS = {
  fr: "/privacy-policy",
  en: "/privacy-policy/en",
} as const satisfies Record<PrivacyPolicyLanguage, string>

export const CONTACT_EMAIL = "hello@timecalendar.app"

const copy = {
  fr: {
    title: "Politique de confidentialité",
    updated: "Dernière mise à jour : 10 décembre 2026",
    switchLabel: "Read in English",
  },
  en: {
    title: "Privacy policy",
    updated: "Last updated: December 10, 2026",
    switchLabel: "Lire en français",
  },
} as const

export function PrivacyPolicyLayout({
  lang,
  children,
}: PropsWithChildren<{ lang: PrivacyPolicyLanguage }>) {
  const text = copy[lang]
  const otherLang: PrivacyPolicyLanguage = lang === "fr" ? "en" : "fr"

  return (
    <DocumentLayout
      lang={lang}
      title={text.title}
      intro={
        <Typography variant="body2" component="p" sx={{ color: "fg.subtle" }}>
          {text.updated}
        </Typography>
      }
      switchTo={{
        to: PRIVACY_POLICY_PATHS[otherLang],
        lang: otherLang,
        label: text.switchLabel,
      }}
      aside={
        <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
          <AppCTAs lang={lang} />
        </Stack>
      }
    >
      {children}
    </DocumentLayout>
  )
}

export function Section({
  id,
  title,
  children,
}: PropsWithChildren<{ id: string; title: string }>) {
  return (
    <Box component="section" id={id} sx={{ scrollMarginTop: 96 }}>
      <Typography variant="h3" component="h2" sx={{ mb: 3 }}>
        {title}
      </Typography>
      <Stack spacing={3}>{children}</Stack>
    </Box>
  )
}

/** A heading inside a section. */
export function SubHeading({ children }: PropsWithChildren) {
  return (
    <Typography variant="title" component="h3" sx={{ pt: 1 }}>
      {children}
    </Typography>
  )
}

export function List({ children }: PropsWithChildren) {
  return (
    <Box
      component="ul"
      sx={{ m: 0, pl: 6, display: "grid", gap: 2, listStyleType: "disc" }}
    >
      {children}
    </Box>
  )
}

export function ExternalLink({
  href,
  children,
}: {
  href: string
  children: ReactNode
}) {
  return (
    <MuiLink href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </MuiLink>
  )
}

export function ContactEmail() {
  return <MuiLink href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</MuiLink>
}
