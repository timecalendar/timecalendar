import { useInitialize } from "keycloakify/login/Template.useInitialize"
import { createElement, lazy, Suspense } from "react"
import type { KcContext } from "./KcContext"
import { PageTheme } from "./components/PageTheme"
import { useI18n } from "./i18n"
import { rememberReturnAddress } from "./lib/returnToApp"
import { findPage } from "./pages"

const OtherPage = lazy(() => import("./OtherPage"))

const KcPage = ({ kcContext }: { kcContext: KcContext }) => {
  const { i18n } = useI18n({ kcContext })
  const { isReadyToRender } = useInitialize({
    kcContext,
    doUseDefaultCss: false,
  })
  if (kcContext.pageId !== "error.ftl") {
    rememberReturnAddress(window.location.href)
  }
  if (!isReadyToRender || i18n.isFetchingTranslations) return null

  const Page = findPage(kcContext.pageId)
  return Page ? (
    <PageTheme>{createElement(Page, { kcContext, i18n })}</PageTheme>
  ) : (
    <Suspense>
      <OtherPage kcContext={kcContext} i18n={i18n} />
    </Suspense>
  )
}

export default KcPage
