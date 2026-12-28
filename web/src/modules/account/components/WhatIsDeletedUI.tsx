import CloudOffOutlined from "@mui/icons-material/CloudOffOutlined"
import LaptopRounded from "@mui/icons-material/LaptopRounded"
import SmartphoneRounded from "@mui/icons-material/SmartphoneRounded"
import { useTranslation } from "react-i18next"
import { RowCard, RowItem } from "@timecalendar/design/components"

/** What a deletion erases, and what stays. */
export function WhatIsDeletedUI() {
  const { t } = useTranslation("account")
  return (
    <RowCard>
      <RowItem
        icon={<CloudOffOutlined />}
        title={t("delete.serversTitle")}
        hint={t("delete.servers")}
      />
      <RowItem
        icon={<LaptopRounded />}
        title={t("delete.browsersTitle")}
        hint={t("delete.browsers")}
      />
      <RowItem icon={<SmartphoneRounded />} title={t("delete.phonesTitle")} />
    </RowCard>
  )
}
