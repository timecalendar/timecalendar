import { SchoolAboutUI } from "@/modules/school/components/about/SchoolAboutUI"
import { SchoolCTAUI } from "@/modules/school/components/cta/SchoolCTAUI"
import { SchoolHeroUI } from "@/modules/school/components/hero/SchoolHeroUI"
import { SchoolCampusesUI } from "@/modules/school/components/SchoolCampusesUI"
import { SchoolFAQUI } from "@/modules/school/components/SchoolFAQUI"
import { SchoolFormationsUI } from "@/modules/school/components/SchoolFormationsUI"
import { SchoolTutorialUI } from "@/modules/school/components/SchoolTutorialUI"
import { SchoolValueUI } from "@/modules/school/components/SchoolValueUI"
import type { School } from "@/modules/school/types/school"

/** The sections of a school's landing page, top to bottom. */
export function SchoolContent({ school }: { school: School }) {
  return (
    <>
      <SchoolHeroUI school={school} />
      <SchoolValueUI universityName={school.name} />
      <SchoolTutorialUI universityName={school.name} />
      <SchoolFAQUI universityName={school.name} />
      <SchoolCampusesUI school={school} />
      <SchoolFormationsUI school={school} />
      <SchoolAboutUI school={school} />
      <SchoolCTAUI schoolName={school.name} />
    </>
  )
}
