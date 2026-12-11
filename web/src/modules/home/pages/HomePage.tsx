import { ConnectAndProjectUI } from "@/modules/home/components/ConnectAndProjectUI"
import { FeatureSectionsUI } from "@/modules/home/components/FeatureSectionsUI"
import { HeroUI } from "@/modules/home/components/HeroUI"

export function HomePage() {
  return (
    <>
      <HeroUI />
      <FeatureSectionsUI />
      <ConnectAndProjectUI />
    </>
  )
}
