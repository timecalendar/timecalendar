import CloudOffOutlined from "@mui/icons-material/CloudOffOutlined"
import DevicesRounded from "@mui/icons-material/DevicesRounded"
import EventNoteOutlined from "@mui/icons-material/EventNoteOutlined"
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined"
import { useTranslation } from "react-i18next"
import { RowCard, RowItem } from "@timecalendar/design/components"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import type { DeletionLanguage } from "../constants"

/** What a deletion erases, what stays, and for how long. */
export function DeletionEffectUI({ lang }: { lang: DeletionLanguage }) {
  const { t } = useTranslation("accountDeletion", { lng: lang })
  return (
    <SectionUI id="effect" title={t("effect.title")}>
      <RowCard>
        <RowItem
          icon={<CloudOffOutlined />}
          title={t("effect.titles.servers")}
          hint={
            <>
              {t("effect.items.content")} {t("effect.items.backups")}
            </>
          }
        />
        <RowItem
          icon={<DevicesRounded />}
          title={t("effect.titles.devices")}
          hint={t("effect.items.devices")}
        />
        <RowItem
          icon={<EventNoteOutlined />}
          title={t("effect.titles.timetable")}
          hint={t("effect.items.timetable")}
        />
        <RowItem
          icon={<ReceiptLongOutlined />}
          title={t("effect.titles.proof")}
          hint={t("effect.items.proof")}
        />
      </RowCard>
    </SectionUI>
  )
}
