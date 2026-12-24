import Button from "@mui/material/Button"
import Stack from "@mui/material/Stack"
import type { SocialProvider } from "../KcContext"
import type { I18n } from "../i18n"
import { useOnce } from "../lib/useOnce"
import { AppleLogo } from "./AppleLogo"
import { GoogleLogo } from "./GoogleLogo"

const ORDER = ["google", "apple"]
const rank = ({ alias }: SocialProvider) =>
  ORDER.includes(alias) ? ORDER.indexOf(alias) : ORDER.length

const LOGOS = { google: GoogleLogo, apple: AppleLogo }

// The colours are the ones of each brand, not ours:
// https://developers.google.com/identity/branding-guidelines
// https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple
const COLORS = {
  google: {
    light: { background: "#FFFFFF", border: "#747775", text: "#1F1F1F" },
    dark: { background: "#131314", border: "#8E918F", text: "#E3E3E3" },
  },
  apple: {
    light: { background: "#000000", border: "#000000", text: "#FFFFFF" },
    dark: { background: "#FFFFFF", border: "#FFFFFF", text: "#000000" },
  },
}

const isBrand = (alias: string): alias is keyof typeof COLORS => alias in COLORS

const colorsOf = (alias: string, scheme: "light" | "dark") => {
  if (!isBrand(alias)) return {}
  const { background, border, text } = COLORS[alias][scheme]
  return {
    color: text,
    borderColor: border,
    "&, &:hover": { backgroundColor: background, borderColor: border },
  }
}

type ProviderButtonsProps = { providers?: SocialProvider[]; i18n: I18n }

export const ProviderButtons = ({ providers, i18n }: ProviderButtonsProps) => {
  const once = useOnce()
  if (!providers?.length) return null
  return (
    <Stack component="ul" spacing={3} sx={{ m: 0, p: 0, listStyle: "none" }}>
      {providers
        .toSorted((a, b) => rank(a) - rank(b))
        .map((provider) => {
          const { alias, displayName, loginUrl } = provider
          const Logo = isBrand(alias) ? LOGOS[alias] : undefined
          return (
            <li key={alias}>
              <Button
                id={`social-${alias}`}
                href={loginUrl}
                onClick={once}
                variant="outlined"
                size="large"
                fullWidth
                startIcon={Logo && <Logo />}
                sx={(theme) => ({
                  // Apple: a title of 43 % of the height. Both the same.
                  fontSize: "1.25rem",
                  fontWeight: 500,
                  letterSpacing: "-0.01em",
                  // The file of Apple brings its own margins.
                  ...(alias === "apple" && {
                    py: 0,
                    "& .MuiButton-startIcon": { mr: 0, my: "-1px" },
                  }),
                  ...colorsOf(alias, "light"),
                  ...theme.applyStyles("dark", colorsOf(alias, "dark")),
                })}
              >
                {i18n.msgStr("tcContinueWith", displayName)}
              </Button>
            </li>
          )
        })}
    </Stack>
  )
}
