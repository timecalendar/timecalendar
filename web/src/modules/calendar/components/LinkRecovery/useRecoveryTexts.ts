import {
  IMPORT_RECOVERY_TEXTS,
  type ImportRecoveryTexts,
} from "@timecalendar/client-core/import-recovery"
import { useTranslation } from "react-i18next"

/** The words of the recovery step, which the phone app shows too. */
export function useRecoveryTexts(): ImportRecoveryTexts {
  const { i18n } = useTranslation()
  return IMPORT_RECOVERY_TEXTS[i18n.resolvedLanguage === "en" ? "en" : "fr"]
}
