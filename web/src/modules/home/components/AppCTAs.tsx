import Box from "@mui/material/Box"
import { useTranslation } from "react-i18next"
import appStoreEnSvg from "@/modules/home/assets/badges/app-store-en.svg"
import appStoreFrSvg from "@/modules/home/assets/badges/app-store-fr.svg"
import googlePlayEnSvg from "@/modules/home/assets/badges/google-play-en.svg"
import googlePlayFrSvg from "@/modules/home/assets/badges/google-play-fr.svg"

export const APP_STORE_URL =
  "https://apps.apple.com/us/app/timecalendar/id1479613630?l=fr"
export const GOOGLE_PLAY_URL =
  "https://play.google.com/store/apps/details?id=fr.samuelprak.timecalendar"

const badgeSx = {
  display: "inline-flex",
  borderRadius: "7px",
  overflow: "hidden",
  transition: "transform 160ms cubic-bezier(0.2, 0, 0, 1)",
  "&:hover": { transform: "translateY(-1px)" },
  "& img": { display: "block", height: 50, width: "auto" },
} as const

const googlePlayDarkHairline = {
  outline: "1px solid rgba(166, 166, 166, 0.72)",
  outlineOffset: "-1px",
} as const

/** The official localized App Store and Google Play SVG badges. */
export function AppCTAs({
  lang,
  onDark = false,
}: {
  lang?: "fr" | "en"
  onDark?: boolean
}) {
  const { t, i18n } = useTranslation("home", lang ? { lng: lang } : undefined)
  const locale: "fr" | "en" =
    lang ?? (i18n.language.startsWith("en") ? "en" : "fr")
  const isEn = locale === "en"

  return (
    <>
      <Box
        component="a"
        href={APP_STORE_URL}
        target="_blank"
        rel="noopener noreferrer"
        sx={badgeSx}
      >
        <img
          alt={t("appStores.appStoreAlt")}
          src={isEn ? appStoreEnSvg : appStoreFrSvg}
          width={isEn ? 150 : 158}
          height={50}
        />
      </Box>
      <Box
        component="a"
        href={GOOGLE_PLAY_URL}
        target="_blank"
        rel="noopener noreferrer"
        sx={(theme) => ({
          ...badgeSx,
          borderRadius: "6.5px",
          ...(onDark ? googlePlayDarkHairline : undefined),
          ...theme.applyStyles("dark", googlePlayDarkHairline),
        })}
      >
        <img
          alt={t("appStores.googlePlayAlt")}
          src={isEn ? googlePlayEnSvg : googlePlayFrSvg}
          width={169}
          height={50}
        />
      </Box>
    </>
  )
}
