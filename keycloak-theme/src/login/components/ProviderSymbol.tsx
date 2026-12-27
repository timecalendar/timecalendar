import AddLinkRounded from "@mui/icons-material/AddLinkRounded"
import Box from "@mui/material/Box"
import { AppleLogo, GoogleLogo } from "@timecalendar/design/components"

/** The mark of Google or Apple for the symbol of a page, as large as an icon. */
export const providerSymbol = (alias: string) => {
  const name = alias.toLowerCase()
  if (name === "google")
    return {
      icon: (
        <Box sx={{ display: "flex", "& > svg": { width: 26, height: 26 } }}>
          <GoogleLogo />
        </Box>
      ),
      tone: "neutral" as const,
    }
  if (name === "apple") return { icon: <AppleLogo />, tone: "neutral" as const }
  return { icon: <AddLinkRounded /> }
}
