import TranslateRounded from "@mui/icons-material/TranslateRounded"
import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import MuiLink from "@mui/material/Link"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"
import { PageHeader, SurfaceCard } from "@timecalendar/design/components"
import { TextLink } from "@/components/RouterLink"

type DocumentPath =
  | "/account-deletion"
  | "/account-deletion/en"
  | "/privacy-policy"
  | "/privacy-policy/en"
  | "/support"
  | "/support/en"

export type DocumentLayoutProps = {
  lang: "fr" | "en"
  title: string
  intro?: ReactNode
  /** The same document in the other language. */
  switchTo: { to: DocumentPath; lang: "fr" | "en"; label: string }
  /** A table of contents of the page's anchored sections. */
  contents?: {
    label: string
    sections: ReadonlyArray<{ id: string; title: string }>
  }
  /** Shown under the header, before the contents (e.g. store badges). */
  aside?: ReactNode
  children: ReactNode
}

/** A long-form text page (privacy policy, support): one readable column. */
export function DocumentLayout({
  lang,
  title,
  intro,
  switchTo,
  contents,
  aside,
  children,
}: DocumentLayoutProps) {
  return (
    <Box lang={lang} sx={{ py: { xs: 10, md: 16 } }}>
      <Container maxWidth="md">
        <Stack spacing={8}>
          <PageHeader
            title={title}
            description={intro}
            actions={
              <TextLink
                to={switchTo.to}
                hrefLang={switchTo.lang}
                lang={switchTo.lang}
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 1.5,
                  "& > svg": { fontSize: 18 },
                }}
              >
                <TranslateRounded aria-hidden />
                {switchTo.label}
              </TextLink>
            }
          />
          {aside}
          {contents && (
            <SurfaceCard tone="sunken">
              <Box component="nav" aria-label={contents.label}>
                <Typography
                  variant="overline"
                  component="h2"
                  sx={{ color: "text.secondary", display: "block", mb: 3 }}
                >
                  {contents.label}
                </Typography>
                <Box
                  component="ol"
                  sx={{
                    m: 0,
                    pl: 5,
                    display: "grid",
                    gap: 2,
                    gridTemplateColumns: { md: "1fr 1fr" },
                    columnGap: 8,
                  }}
                >
                  {contents.sections.map(({ id, title: sectionTitle }) => (
                    <li key={id}>
                      <MuiLink href={`#${id}`}>{sectionTitle}</MuiLink>
                    </li>
                  ))}
                </Box>
              </Box>
            </SurfaceCard>
          )}
          <Stack
            spacing={12}
            sx={{
              color: "text.secondary",
              "& h2, & h3, & strong": { color: "text.primary" },
              "& strong": { fontWeight: 650 },
              "& p": { m: 0 },
              "& code": {
                fontFamily: (theme) => theme.typography.code.fontFamily,
                fontSize: "0.875em",
                px: 1,
                py: 0.25,
                borderRadius: "4px",
                backgroundColor: "bg.sunken",
                color: "text.primary",
              },
            }}
          >
            {children}
          </Stack>
        </Stack>
      </Container>
    </Box>
  )
}
