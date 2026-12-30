import Box from "@mui/material/Box"
import { keyframes } from "@mui/material/styles"
import { useTranslation } from "react-i18next"
import enCalendarDarkShot from "@/modules/home/assets/screenshots/en-calendar-dark.webp"
import enCalendarShot from "@/modules/home/assets/screenshots/en-calendar.webp"
import enHomeDarkShot from "@/modules/home/assets/screenshots/en-home-dark.webp"
import enHomeShot from "@/modules/home/assets/screenshots/en-home.webp"
import frCalendarDarkShot from "@/modules/home/assets/screenshots/fr-calendar-dark.webp"
import frCalendarShot from "@/modules/home/assets/screenshots/fr-calendar.webp"
import frHomeDarkShot from "@/modules/home/assets/screenshots/fr-home-dark.webp"
import frHomeShot from "@/modules/home/assets/screenshots/fr-home.webp"
import { ScreenshotCrop } from "@/modules/home/components/ScreenshotCrop"

const EASE = "cubic-bezier(0.2, 0.7, 0.2, 1)"

const settle = (rotate: string) => keyframes`
  from { opacity: 0; transform: translateY(28px) rotate(0deg); }
  to { opacity: 1; transform: translateY(0) rotate(${rotate}); }
`

const settleSx = (rotate: string, delay: number) => ({
  transform: `rotate(${rotate})`,
  animation: `${settle(rotate)} 780ms ${EASE} ${delay}ms backwards`,
  "@media (prefers-reduced-motion: reduce)": { animation: "none" },
})

export function HeroVisualsUI({ isEn }: { isEn: boolean }) {
  const { t } = useTranslation("home")
  const calendarSrc = isEn ? enCalendarShot : frCalendarShot
  const calendarDarkSrc = isEn ? enCalendarDarkShot : frCalendarDarkShot
  const homeSrc = isEn ? enHomeShot : frHomeShot
  const homeDarkSrc = isEn ? enHomeDarkShot : frHomeDarkShot

  return (
    <Box
      sx={{
        position: "relative",
        width: "100%",
        maxWidth: 500,
        mx: "auto",
        aspectRatio: "1 / 1.05",
      }}
    >
      <Box
        aria-hidden
        sx={(theme) => ({
          position: "absolute",
          inset: "6% 0 4% 12%",
          borderRadius: "34px",
          backgroundColor: "#F0365A",
          ...theme.applyStyles("dark", {
            backgroundColor: "#B81D3E",
          }),
          ...settleSx("-3deg", 0),
        })}
      />
      <ScreenshotCrop
        eager
        fetchPriority="high"
        src={calendarSrc}
        darkSrc={calendarDarkSrc}
        alt={t("hero.calendarAlt")}
        y={330}
        h={1720}
        sx={{
          position: "absolute",
          top: 0,
          right: "4%",
          width: "60%",
          ...settleSx("3.5deg", 100),
        }}
      />
      <ScreenshotCrop
        eager
        src={homeSrc}
        darkSrc={homeDarkSrc}
        alt={t("hero.homeAlt")}
        x={24}
        y={660}
        w={1158}
        h={800}
        radius={22}
        sx={{
          position: "absolute",
          left: 0,
          bottom: "5%",
          width: "78%",
          ...settleSx("-4deg", 220),
        }}
      />
    </Box>
  )
}
