import { createElement, useState } from "react"
import type { KcContext } from "../KcContext"
import { PageTheme } from "../components/PageTheme"
import { useI18n } from "../i18n"
import { remember } from "../lib/tabMemory"
import { findPage } from "../pages"
import { getKcContextMock } from "./getKcContextMock"
import { type PageState, type StateName, states } from "./states"

export type PagePreviewProps = { state: StateName; language: "fr" | "en" }

/** One page as Keycloak would show it, without a Keycloak. */
export const PagePreview = ({ state, language }: PagePreviewProps) => {
  const { pageId, context, ...texts }: PageState = states[state]
  const [kcContext] = useState(() => {
    sessionStorage.clear()
    if (texts.waitedForEmail) remember("waitingForEmail", "yes")
    const mock: KcContext = getKcContextMock({
      pageId,
      overrides: context,
    })
    if (mock.locale) mock.locale.currentLanguageTag = language
    return mock
  })
  const { i18n } = useI18n({ kcContext })
  if (i18n.isFetchingTranslations) return null

  const { fieldErrors = {}, message, messageHeader } = texts
  const errorOf = (field: string) =>
    (fieldErrors[field] ?? []).map((text) => i18n.msgStr(...text)).join(" ")
  const page = findPage(pageId)
  return (
    page && (
      <PageTheme>
        {createElement(page, {
          i18n,
          kcContext: {
            ...kcContext,
            ...(messageHeader && {
              messageHeader: i18n.msgStr(...messageHeader),
            }),
            message: message && {
              type: message.type,
              summary: i18n.msgStr(...message.text),
            },
            messagesPerField: {
              ...kcContext.messagesPerField,
              get: errorOf,
              existsError: (...fields: string[]) =>
                fields.some((field) => field in fieldErrors),
              getFirstError: (...fields: string[]) =>
                fields.map(errorOf).find(Boolean) ?? "",
            },
          } as KcContext,
        })}
      </PageTheme>
    )
  )
}
