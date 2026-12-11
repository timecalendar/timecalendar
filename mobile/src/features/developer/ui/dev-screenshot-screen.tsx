import { Stack, useLocalSearchParams, useRouter } from "expo-router"
import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"

import { isDevVariant } from "@/config/variant"
import { RootPage, StatusView } from "@/design"
import {
  resetScreenshotShowcase,
  type ScreenshotLocale,
  type ScreenshotScreen,
  type ScreenshotTheme,
  seedScreenshotShowcase,
} from "@/features/developer/data"
import { useLeaveToHome } from "@/hooks/use-leave-to-home"
import { useRecordedAction } from "@/hooks/use-recorded-action"

function parseLocale(raw: string | undefined): ScreenshotLocale {
  return raw === "en" ? "en" : "fr"
}

function parseTheme(raw: string | undefined): ScreenshotTheme {
  return raw === "dark" ? "dark" : "light"
}

function parseScreen(raw: string | undefined): ScreenshotScreen {
  if (raw === "calendar" || raw === "tasks") return raw
  return "home"
}

/**
 * Dev-only deep-link seam (`timecalendar-dev://dev-screenshot?locale=fr&theme=light&screen=home`)
 * that seeds the deterministic screenshot showcase dataset and routes directly
 * to the requested screen. Always redirects home in production builds.
 */
export function DevScreenshotScreen() {
  return isDevVariant() ? (
    <DevScreenshotSeeder />
  ) : (
    <ProductionDevScreenshotGuard />
  )
}

function ProductionDevScreenshotGuard() {
  useLeaveToHome()
  return null
}

function DevScreenshotSeeder() {
  const { t } = useTranslation()
  const router = useRouter()
  const { action, locale, theme, screen } = useLocalSearchParams<{
    action?: string
    locale?: string
    theme?: string
    screen?: string
  }>()
  const { run, failed } = useRecordedAction()

  const resolvedAction = action === "reset" ? "reset" : "seed"
  const resolvedLocale = parseLocale(locale)
  const resolvedTheme = parseTheme(theme)
  const resolvedScreen = parseScreen(screen)
  const requestKey = `${resolvedAction}:${resolvedLocale}:${resolvedTheme}:${resolvedScreen}`

  const handledKeyRef = useRef<string | null>(null)
  const mountedRef = useRef(false)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (handledKeyRef.current === requestKey) return
    handledKeyRef.current = requestKey

    void run("dev-screenshot", async () => {
      if (resolvedAction === "reset") {
        resetScreenshotShowcase()
        return
      }
      await seedScreenshotShowcase({
        locale: resolvedLocale,
        theme: resolvedTheme,
      })
    }).then((ok) => {
      if (!ok || !mountedRef.current) return
      if (resolvedAction === "reset") {
        if (router.canDismiss()) router.dismissTo("/")
        else router.replace("/")
        return
      }
      if (resolvedScreen === "tasks") {
        router.replace("/tasks")
        return
      }
      const tabTarget = resolvedScreen === "calendar" ? "/calendar" : "/"
      if (router.canDismiss()) router.dismissTo(tabTarget)
      else router.replace(tabTarget)
    })
  }, [
    requestKey,
    resolvedAction,
    resolvedLocale,
    resolvedTheme,
    resolvedScreen,
    run,
    router,
  ])

  const leave = () => {
    if (router.canGoBack()) router.back()
    else router.replace("/")
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: t("developer.title"),
          headerBackButtonDisplayMode: "minimal",
        }}
      />
      <RootPage lane="readable" testID="dev-screenshot-content">
        {failed ? (
          <StatusView
            kind="error"
            presentation="screen"
            title={t("devImport.errorTitle")}
            caption={t("devImport.error")}
            testID="dev-screenshot-error"
            action={{
              label: t("devImport.goBack"),
              testID: "dev-screenshot-go-back",
              onPress: leave,
            }}
          />
        ) : (
          <StatusView
            kind="loading"
            presentation="screen"
            title={t("devImport.importing")}
            testID="dev-screenshot-loading"
          />
        )}
      </RootPage>
    </>
  )
}
