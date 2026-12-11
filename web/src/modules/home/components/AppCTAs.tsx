import Box from "@mui/material/Box"
import appStoreImg from "@/modules/home/assets/app_store.png"
import googlePlayImg from "@/modules/home/assets/google_play.png"

export const APP_STORE_URL =
  "https://apps.apple.com/us/app/timecalendar/id1479613630?l=fr"
export const GOOGLE_PLAY_URL =
  "https://play.google.com/store/apps/details?id=fr.samuelprak.timecalendar"

const alts = {
  fr: {
    appStore: "Télécharger dans l'App Store",
    googlePlay: "Disponible sur Google Play",
  },
  en: {
    appStore: "Download on the App Store",
    googlePlay: "Get it on Google Play",
  },
} as const

const badgeSx = {
  display: "inline-flex",
  borderRadius: "8px",
  transition: "transform 160ms cubic-bezier(0.2, 0, 0, 1)",
  "&:hover": { transform: "translateY(-1px)" },
  "& img": { display: "block", height: 50, width: "auto" },
} as const

/** The App Store and Google Play badges. */
export function AppCTAs({ lang = "fr" }: { lang?: "fr" | "en" }) {
  const alt = alts[lang]
  return (
    <>
      <Box
        component="a"
        href={APP_STORE_URL}
        target="_blank"
        rel="noopener noreferrer"
        sx={badgeSx}
      >
        <img alt={alt.appStore} src={appStoreImg} width={158} height={50} />
      </Box>
      <Box
        component="a"
        href={GOOGLE_PLAY_URL}
        target="_blank"
        rel="noopener noreferrer"
        sx={badgeSx}
      >
        <img alt={alt.googlePlay} src={googlePlayImg} width={168} height={50} />
      </Box>
    </>
  )
}
