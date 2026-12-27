import Button, { type ButtonProps } from "@mui/material/Button"
import { AppleLogo } from "./AppleLogo"
import { GoogleLogo } from "./GoogleLogo"

export type Provider = "google" | "apple"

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

const colorsOf = (provider: Provider, scheme: "light" | "dark") => {
  const { background, border, text } = COLORS[provider][scheme]
  return {
    "&, &:hover": {
      backgroundColor: background,
      borderColor: border,
      color: text,
    },
  }
}

export type ProviderButtonProps = Omit<
  ButtonProps,
  "sx" | "variant" | "size" | "startIcon"
> & {
  /** None of the two: the same button in our colours, with `icon`. */
  provider?: Provider
  icon?: ButtonProps["startIcon"]
}

/** A way to sign in, in the look that its brand asks for. */
export const ProviderButton = ({
  provider,
  icon,
  ...props
}: ProviderButtonProps) => {
  const Logo = provider && LOGOS[provider]
  return (
    <Button
      {...props}
      variant="outlined"
      size="large"
      fullWidth
      startIcon={Logo ? <Logo /> : icon}
      sx={(theme) => ({
        // 44 px is the height that Apple recommends. Its title is 43 % of
        // that in the system font; ours looks bigger at the same size.
        minHeight: 44,
        py: 0,
        fontSize: "1.0625rem",
        fontWeight: 500,
        letterSpacing: "-0.01em",
        // The file of Apple brings its own margins.
        ...(provider === "apple" && {
          "& .MuiButton-startIcon": { mr: 0, my: "-1px" },
        }),
        ...(provider && {
          ...colorsOf(provider, "light"),
          ...theme.applyStyles("dark", colorsOf(provider, "dark")),
        }),
      })}
    />
  )
}
