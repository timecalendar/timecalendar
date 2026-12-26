import { useTranslation } from "react-i18next"
import type { RepeatPage } from "./RepeatChoiceField"

export function RepeatPageTitle({ page }: { page: RepeatPage }) {
  const { t } = useTranslation("repeat")
  return page === "custom" ? t("page.title") : t("label")
}
