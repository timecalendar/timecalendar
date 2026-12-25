import { useTranslation } from "react-i18next"

import { ListRow, type ListRowPosition, Thumbnail } from "@/design"
import { type SchoolListItem } from "@/features/school-selection/data"
import { ThumbnailSize } from "@/theme"

import { useStartImport } from "./use-start-import"

export function SchoolRow({
  school,
  position,
}: {
  school: SchoolListItem
  position: ListRowPosition
}) {
  const { t } = useTranslation()
  const startImport = useStartImport()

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
      onPress={() => startImport(school)}
    />
  )
}
