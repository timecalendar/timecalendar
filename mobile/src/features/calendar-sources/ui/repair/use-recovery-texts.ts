import {
  IMPORT_RECOVERY_TEXTS,
  type ImportRecoveryTexts,
} from "@timecalendar/client-core/import-recovery"
import { useTranslation } from "react-i18next"

/** The words that the website also uses. */
export function useRecoveryTexts(): ImportRecoveryTexts {
  const { i18n } = useTranslation()
  const language = i18n.resolvedLanguage ?? i18n.language
  return IMPORT_RECOVERY_TEXTS[language.startsWith("fr") ? "fr" : "en"]
}
