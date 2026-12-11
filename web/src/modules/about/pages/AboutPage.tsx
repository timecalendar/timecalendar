import { AboutBetaUI } from "@/modules/about/components/AboutBetaUI"
import { AboutHeroUI } from "@/modules/about/components/AboutHeroUI"
import { AboutProcessUI } from "@/modules/about/components/AboutProcessUI"

export function AboutPage() {
  return (
    <>
      <AboutHeroUI />
      <AboutProcessUI />
      <AboutBetaUI />
    </>
  )
}
