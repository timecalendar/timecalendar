import { useTranslation } from "react-i18next"

import { ListRow, type ListRowPosition, Thumbnail } from "@/design"
import { type SchoolListItem } from "@/features/school-selection/data"
import { ThumbnailSize } from "@/theme"

export function SchoolRow({
  school,
  position,
  onChoose,
}: {
  school: SchoolListItem
  position: ListRowPosition
  onChoose: (school: SchoolListItem) => void
}) {
  const { t } = useTranslation()

  return (
    <ListRow
      testID={`onboarding-school-row-${school.id}`}
      label={school.name}
      hint={t("onboarding.school.rowHint")}
      leading={{
        element: (
          <Thumbnail
            source={{
              light: school.imageUrl,
              dark: school.imageUrlDark ?? undefined,
            }}
            size="medium"
            monogram={school.name.trim().charAt(0).toUpperCase()}
            testID={`onboarding-school-logo-${school.id}`}
          />
        ),
        width: ThumbnailSize.medium,
      }}
      position={position}
      trailing="chevron"
      onPress={() => onChoose(school)}
    />
  )
}
