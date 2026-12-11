import type {
  SchoolForList,
  SchoolForSeo,
  SchoolProfileGet,
} from "@timecalendar/api-client"
import type {
  School,
  SchoolProfile,
  SchoolSummary,
} from "@/modules/school/types/school"

export const toSchoolSummary = (dto: SchoolForList): SchoolSummary => ({
  id: dto.id,
  name: dto.name,
  seoUrl: dto.seoUrl,
  imageUrl: dto.imageUrl,
})

export const toSchoolProfile = (
  dto: SchoolProfileGet | undefined,
): SchoolProfile => ({
  campuses: (dto?.campuses ?? []).map(({ name, location }) => ({
    name,
    location,
  })),
  formations: dto?.formations ?? [],
  domains: dto?.domains ?? [],
  tags: dto?.tags ?? [],
  description: dto?.description,
  studentCount: dto?.studentCount,
  excellenceTitle: dto?.excellenceTitle,
  excellenceDescription: dto?.excellenceDescription,
  campusLocationContext: dto?.campusLocationContext,
})

export const toSchool = (dto: SchoolForSeo): School => ({
  ...toSchoolSummary(dto),
  profile: toSchoolProfile(dto.profile),
})
