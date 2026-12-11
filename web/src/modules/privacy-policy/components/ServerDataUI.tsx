import { Fragment } from "react"
import { Trans, useTranslation } from "react-i18next"
import { ListUI } from "@/modules/privacy-policy/components/ListUI"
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

const DIAGNOSTICS = ["crashlytics", "analytics"] as const

export type ServerDataUIProps = { lang: PrivacyPolicyLanguage }

/** What the servers, diagnostics and camera handle. */
export function ServerDataUI({ lang }: ServerDataUIProps) {
  const { t } = useTranslation("privacyPolicy", { lng: lang })
  return (
    <>
      <SectionUI id={t("server.id")} title={t("server.title")}>
        {SERVER_TOPICS.map((topic) => (
          <Fragment key={topic}>
            <SubHeadingUI>{t(`server.${topic}.title`)}</SubHeadingUI>
            <p>{t(`server.${topic}.body`)}</p>
          </Fragment>
        ))}
      </SectionUI>

      <SectionUI id={t("diagnostics.id")} title={t("diagnostics.title")}>
        <ListUI>
          {DIAGNOSTICS.map((item) => (
            <li key={item}>
              <Trans
                t={t}
                i18nKey={`diagnostics.items.${item}`}
                components={{ strong: <strong /> }}
              />
            </li>
          ))}
        </ListUI>
        <p>{t("diagnostics.notLinked")}</p>
      </SectionUI>

      <SectionUI id={t("camera.id")} title={t("camera.title")}>
        <p>{t("camera.body")}</p>
      </SectionUI>
    </>
  )
}
