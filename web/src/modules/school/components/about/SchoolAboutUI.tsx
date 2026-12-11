import Grid from "@mui/material/Grid"
import { useTranslation } from "react-i18next"
import { formatUniversityName } from "@/modules/school/business/school"
import type { School } from "@/modules/school/types/school"
import { PageSection } from "@/modules/shared/components/ui/PageSection"
import { SchoolDomainsUI } from "./SchoolDomainsUI"
import { SchoolExcellenceUI } from "./SchoolExcellenceUI"
import { SchoolStatsUI } from "./SchoolStatsUI"
import { WhyTimeCalendarUI } from "./WhyTimeCalendarUI"

type SchoolAboutUIProps = {
  school: Pick<School, "name" | "profile">
}

export function SchoolAboutUI({
  school: { profile, name },
}: SchoolAboutUIProps) {
  const { t, i18n } = useTranslation("school")
  const displayName = formatUniversityName(name, i18n.language)

  return (
    <PageSection
      header={{
        title: t("about.title", { university: displayName }),
        description: profile.description?.replace(
          "{universityName}",
          displayName,
        ),
      }}
    >
      <SchoolStatsUI profile={profile} />
      <SchoolDomainsUI domains={profile.domains} />
      <Grid container spacing={12}>
        {profile.excellenceTitle && profile.excellenceDescription && (
          <SchoolExcellenceUI
            title={profile.excellenceTitle}
            description={profile.excellenceDescription.replace(
              "{universityName}",
              displayName,
            )}
            tags={profile.tags}
          />
        )}
        <WhyTimeCalendarUI schoolName={name} />
      </Grid>
    </PageSection>
  )
}
