import { useTranslation } from "react-i18next"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import type { DeletionLanguage } from "../constants"

const ITEMS = ["content", "backups", "timetable", "devices", "proof"] as const

/** What a deletion erases, what stays, and for how long. */
export function DeletionEffectUI({ lang }: { lang: DeletionLanguage }) {
  const { t } = useTranslation("accountDeletion", { lng: lang })
  return (
    <SectionUI id="effect" title={t("effect.title")}>
      <ListUI>
        {ITEMS.map((item) => (
          <li key={item}>{t(`effect.items.${item}`)}</li>
        ))}
      </ListUI>
    </SectionUI>
  )
}
