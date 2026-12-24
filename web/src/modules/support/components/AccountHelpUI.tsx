import { Trans, useTranslation } from "react-i18next"
import { ContactEmailUI } from "@/modules/privacy-policy/components/ContactEmailUI"
import { ExternalLinkUI } from "@/modules/privacy-policy/components/ExternalLinkUI"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { ACCOUNT_DELETION_URL } from "@/modules/privacy-policy/constants"
import { AppLabelUI } from "@/modules/support/components/AppLabelUI"
import { SupportSectionUI } from "@/modules/support/components/SupportSectionUI"
import type { SupportLanguage } from "@/modules/support/constants"

const LOST_NOTES = [
  "sameAccount",
  "waiting",
  "withoutClass",
  "setAside",
  "deleted",
] as const

const SIGN_IN = [
  "notSchool",
  "sameButton",
  "forgotten",
  "clock",
  "lostPhone",
] as const

const DELETION = ["inApp", "website", "cannotSignIn", "noAccount"] as const

const components = {
  app: <AppLabelUI />,
  strong: <strong />,
  contact: <ContactEmailUI />,
  deletion: <ExternalLinkUI href={ACCOUNT_DELETION_URL} />,
}

export type AccountHelpUIProps = { lang: SupportLanguage }

/** Lost notes, sign-in trouble and deletion. */
export function AccountHelpUI({ lang }: AccountHelpUIProps) {
  const { t } = useTranslation("support", { lng: lang })
  return (
    <>
      <SupportSectionUI lang={lang} section="lostNotes">
        <p>{t("lostNotes.intro")}</p>
        <ListUI>
          {LOST_NOTES.map((item) => (
            <li key={item}>
              <Trans
                t={t}
                i18nKey={`lostNotes.items.${item}`}
                components={components}
              />
            </li>
          ))}
        </ListUI>
      </SupportSectionUI>

      <SupportSectionUI lang={lang} section="signIn">
        <p>{t("signIn.intro")}</p>
        <ListUI>
          {SIGN_IN.map((item) => (
            <li key={item}>
              <Trans
                t={t}
                i18nKey={`signIn.items.${item}`}
                components={components}
              />
            </li>
          ))}
        </ListUI>
        <p>
          <Trans t={t} i18nKey="signIn.help" components={components} />
        </p>
      </SupportSectionUI>

      <SupportSectionUI lang={lang} section="deletion">
        <ListUI>
          {DELETION.map((item) => (
            <li key={item}>
              <Trans
                t={t}
                i18nKey={`deletion.items.${item}`}
                components={components}
              />
            </li>
          ))}
        </ListUI>
        <p>{t("deletion.effect")}</p>
      </SupportSectionUI>
    </>
  )
}
