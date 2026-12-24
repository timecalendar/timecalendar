import { Fragment } from "react"
import { useTranslation } from "react-i18next"
import { SectionUI } from "@/modules/privacy-policy/components/SectionUI"
import { SubHeadingUI } from "@/modules/privacy-policy/components/SubHeadingUI"
import type { PrivacyPolicyLanguage } from "@/modules/privacy-policy/constants"

const SERVER_TOPICS = [
  "calendars",
  "notifications",
  "contactForm",
  "migration",
  "logs",
] as const

type Topic = (typeof SERVER_TOPICS)[number]

const bodyOf = (topic: Topic, withAccount: boolean) =>
  !withAccount || topic === "calendars" || topic === "contactForm"
    ? (`server.${topic}.body` as const)
    : (`server.${topic}.bodyWithAccount` as const)

export type ServerDataUIProps = {
  lang: PrivacyPolicyLanguage
  /** Whether the policy describes the optional account. */
  withAccount: boolean
}

/** What the servers handle. */
export function ServerDataUI({ lang, withAccount }: ServerDataUIProps) {
  const { t } = useTranslation("privacyPolicy", { lng: lang })
  return (
    <SectionUI
      id={t("server.id")}
      title={t(withAccount ? "server.titleWithAccount" : "server.title")}
    >
      {SERVER_TOPICS.map((topic) => (
        <Fragment key={topic}>
          <SubHeadingUI>{t(`server.${topic}.title`)}</SubHeadingUI>
          <p>{t(bodyOf(topic, withAccount))}</p>
        </Fragment>
      ))}
    </SectionUI>
  )
}
