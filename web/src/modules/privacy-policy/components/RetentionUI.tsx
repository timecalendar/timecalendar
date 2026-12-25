import { Trans, useTranslation } from "react-i18next"
import { ContactEmailUI } from "@/modules/privacy-policy/components/ContactEmailUI"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import { SubHeadingUI } from "@/modules/privacy-policy/components/SubHeadingUI"
import type { PrivacyPolicyLanguage } from "@/modules/privacy-policy/constants"

const RETENTION = ["local", "identifiers", "messages", "crashReports"] as const

const RETENTION_FOR_EVERYONE = [
  "local",
  "identifiersWithAccount",
  "messages",
  "crashReports",
  "logs",
] as const

const RETENTION_OF_AN_ACCOUNT = [
  "account",
  "deletedItems",
  "acceptedChanges",
  "backups",
  "deletionProof",
  "closedAccount",
  "unusedSignIn",
  "setAside",
  "sessions",
] as const

export type RetentionUIProps = {
  lang: PrivacyPolicyLanguage
  /** Whether the policy describes the optional account. */
  withAccount: boolean
}

/** How long each kind of data is kept. `retention.test.ts` checks the periods. */
export function RetentionUI({ lang, withAccount }: RetentionUIProps) {
  const { t } = useTranslation("privacyPolicy", { lng: lang })
  const list = (
    items: ReadonlyArray<
      | (typeof RETENTION)[number]
      | (typeof RETENTION_FOR_EVERYONE)[number]
      | (typeof RETENTION_OF_AN_ACCOUNT)[number]
    >,
  ) => (
    <ListUI>
      {items.map((item) => (
        <li key={item}>
          <Trans
            t={t}
            i18nKey={`retention.items.${item}`}
            components={{ contact: <ContactEmailUI /> }}
          />
        </li>
      ))}
    </ListUI>
  )
  return (
    <SectionUI id={t("retention.id")} title={t("retention.title")}>
      {withAccount ? (
        <>
          <SubHeadingUI>{t("retention.groups.everyone")}</SubHeadingUI>
          {list(RETENTION_FOR_EVERYONE)}
          <SubHeadingUI>{t("retention.groups.account")}</SubHeadingUI>
          {list(RETENTION_OF_AN_ACCOUNT)}
        </>
      ) : (
        list(RETENTION)
      )}
    </SectionUI>
  )
}
