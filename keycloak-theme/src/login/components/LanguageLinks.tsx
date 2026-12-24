import Link from "@mui/material/Link"
import Stack from "@mui/material/Stack"
import type { I18n } from "../i18n"

/** One link per language: a menu for two of them would only hide the other. */
export const LanguageLinks = ({ i18n }: { i18n: I18n }) => {
  const { enabledLanguages, currentLanguage, msgStr } = i18n
  if (enabledLanguages.length < 2) return null
  return (
    <Stack
      component="nav"
      direction="row"
      spacing={2}
      aria-label={msgStr("tcLanguage")}
    >
      {enabledLanguages.map(({ languageTag, label, href }) => {
        const current = languageTag === currentLanguage.languageTag
        return (
          <Link
            key={languageTag}
            href={href}
            lang={languageTag}
            hrefLang={languageTag}
            aria-current={current ? "true" : undefined}
            underline={current ? "none" : "always"}
            sx={{
              display: "inline-flex",
              alignItems: "center",
              minHeight: 44,
              px: 2,
              typography: "label",
              color: current ? "fg.default" : "fg.muted",
            }}
          >
            {label}
          </Link>
        )
      })}
    </Stack>
  )
}
