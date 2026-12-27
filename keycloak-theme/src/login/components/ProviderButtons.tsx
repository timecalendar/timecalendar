import Stack from "@mui/material/Stack"
import { type Provider, ProviderButton } from "@timecalendar/design/components"
import type { SocialProvider } from "../KcContext"
import type { I18n } from "../i18n"
import { useOnce } from "../lib/useOnce"

const ORDER = ["google", "apple"]
const rank = ({ alias }: SocialProvider) =>
  ORDER.includes(alias) ? ORDER.indexOf(alias) : ORDER.length

const isBrand = (alias: string): alias is Provider => ORDER.includes(alias)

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
          return (
            <li key={alias}>
              <ProviderButton
                id={`social-${alias}`}
                href={loginUrl}
                onClick={once}
                provider={isBrand(alias) ? alias : undefined}
              >
                {i18n.msgStr("tcContinueWith", displayName)}
              </ProviderButton>
            </li>
          )
        })}
    </Stack>
  )
}
