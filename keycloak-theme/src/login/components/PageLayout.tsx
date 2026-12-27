import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { type ReactNode, useEffect } from "react"
import type { I18n } from "../i18n"
import {
  SymbolTile,
  type SymbolTileProps,
} from "@timecalendar/design/components"
import { Brand } from "./Brand"
import { LanguageLinks } from "./LanguageLinks"
import { PageText } from "./PageText"

type PageLayoutProps = {
  i18n: I18n
  /** On a page that says one thing: how it went, before any word. */
  symbol?: Pick<SymbolTileProps, "icon" | "tone">
  title: string
  /** One short sentence, or whose account this is. */
  text?: ReactNode
  children?: ReactNode
}

/** The page itself on a phone, a card in the middle of a larger screen. */
export const PageLayout = ({
  i18n,
  symbol,
  title,
  text,
  children,
}: PageLayoutProps) => {
  useEffect(() => {
    document.title = `${title} - TimeCalendar`
  }, [title])

  return (
    <Box
      sx={{
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: { xs: "flex-start", sm: "center" },
        gap: 6,
        px: { xs: 5, sm: 6 },
        py: { xs: 6, sm: 10 },
      }}
    >
      <Box
        component="main"
        sx={{
          width: "100%",
          maxWidth: { xs: 480, sm: 440 },
          p: { sm: 8 },
          border: { sm: 1 },
          borderColor: { sm: "border.default" },
          borderRadius: { sm: "20px" },
          bgcolor: { sm: "bg.surface" },
        }}
      >
        <Brand />
        <Stack useFlexGap spacing={5} sx={{ mt: 8 }}>
          <Stack
            useFlexGap
            spacing={2}
            sx={{ alignItems: "center", textAlign: "center" }}
          >
            {symbol && (
              <Box sx={{ mb: 2 }}>
                <SymbolTile {...symbol} />
              </Box>
            )}
            <Typography
              component="h1"
              variant="h2"
              sx={{
                fontSize: "1.5rem",
                wordSpacing: "0.08em",
                textWrap: "balance",
                overflowWrap: "anywhere",
              }}
            >
              {title}
            </Typography>
            {text && <PageText>{text}</PageText>}
          </Stack>
          {children}
        </Stack>
      </Box>
      <LanguageLinks i18n={i18n} />
    </Box>
  )
}
