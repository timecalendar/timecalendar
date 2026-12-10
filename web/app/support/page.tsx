import type { Metadata } from "next"
import { HomeLayout } from "modules/shared/components/layouts/HomeLayout"
import { SupportFr } from "./_components/SupportFr"
import { SUPPORT_PATHS } from "./_components/SupportLayout"

export const metadata: Metadata = {
  title: "Aide et support - TimeCalendar",
  description:
    "Importer l’emploi du temps de votre établissement, résoudre un problème de mise à jour ou de notifications, signaler un bug et contacter TimeCalendar.",
  alternates: {
    canonical: SUPPORT_PATHS.fr,
    languages: { fr: SUPPORT_PATHS.fr, en: SUPPORT_PATHS.en },
  },
}

const SupportPage = () => (
  <HomeLayout>
    <SupportFr />
  </HomeLayout>
)

export default SupportPage
