import type { Metadata } from "next"
import { HomeLayout } from "modules/shared/components/layouts/HomeLayout"
import { SupportEn } from "../_components/SupportEn"
import { SUPPORT_PATHS } from "../_components/SupportLayout"

export const metadata: Metadata = {
  title: "Help and support - TimeCalendar",
  description:
    "Import your school timetable, fix update or notification problems, report a bug and contact TimeCalendar.",
  alternates: {
    canonical: SUPPORT_PATHS.en,
    languages: { fr: SUPPORT_PATHS.fr, en: SUPPORT_PATHS.en },
  },
}

const SupportEnPage = () => (
  <HomeLayout>
    <SupportEn />
  </HomeLayout>
)

export default SupportEnPage
