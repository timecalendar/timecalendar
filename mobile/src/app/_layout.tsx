// Side-effect import: initializes the single module-scoped i18next instance
// (synchronous, from bundled catalogs) before any screen renders text.
import "@/i18n"
// Side-effect import: registers the FCM background-message handler at module
// init so it runs before the JS app finishes booting (RNFB drops quit-state
// messages otherwise — ADR 026). The inverse of Crashlytics, which needs no
// startup import because it auto-installs natively; the background handler is a
// JS registration that must run early. Import only — no init logic here.
import "@/firebase"

import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client"
import { Stack, ThemeProvider } from "expo-router"
import { StatusBar } from "expo-status-bar"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { KeyboardProvider } from "react-native-keyboard-controller"

import { queryClient } from "@/api/query-client"
import { startQueryManagers } from "@/api/query-managers"
import {
  buildCompactRootScreenOptions,
  modalRoute,
  pageRoute,
  sheetRoute,
  statusBarRoute,
} from "@/components/chrome"
import { RootErrorBoundary } from "@/components/root-error-boundary"
import { runMigrations } from "@/db/migrate"
import { AccountConnection } from "@/features/account"
import { useSessionEndings } from "@/features/account/data/leaving"
import { DataRemovalGate } from "@/features/account/ui/leaving"
import {
  useActivityForegroundRefresh,
  useActivityOwnershipReconciliation,
} from "@/features/activity"
import { useStartupSync } from "@/features/calendar"
import {
  saveSubscriptionsAtStart,
  usePendingCalendarDeletesRuntime,
} from "@/features/calendar-sources"
import { touchesOfApp } from "@/features/calendar/data"
import { startClassMarks } from "@/features/class-marks/data"
import {
  useClassReminderTapRouting,
  useClassRemindersSync,
} from "@/features/class-reminders"
import { EnvironmentRuntimeGate } from "@/features/environment"
import {
  saveTaskOwnersAtStart,
  saveTaskPositionsAtStart,
} from "@/features/event-checklists"
import {
  BootstrapGate,
  createBootstrapStage,
  MigrationReportRuntime,
  runLegacyMigration,
} from "@/features/legacy-migration"
import {
  useNotificationSyncRuntime,
  useNotificationTapRouting,
} from "@/features/notifications"
import { persistOptions } from "@/features/school-selection"
import { SplashScreen } from "@/features/splash/ui"
import { SyncRuntime } from "@/features/sync"
import { useWidgetSnapshotSync } from "@/features/widgets"
import {
  useColorScheme,
  useNativeColorSchemeSync,
} from "@/hooks/use-color-scheme"
import { LocaleSynchronizer } from "@/i18n/locale-synchronizer"
import { buildNavTheme, Colors } from "@/theme"
import { OtaUpdateRuntime } from "@/updates"
import {
  NativeLayoutObserver,
  WorkspaceContinuityCoordinator,
  WorkspaceProvider,
} from "@/workspace"

// Anchor the back stack at the tab group so a cold deep link into a non-tab
// route (e.g. timecalendar-dev://personal-event-form, or a notification target)
// can navigate back to the app instead of dead-ending: without this, the
// deep-linked screen is the only entry in the stack and router.back() is a
// no-op (the personal-event form's save/delete would leave the user stranded).
export const unstable_settings = {
  initialRouteName: "(tabs)",
}

// Expo Router mounts this in place of the whole tree when a render throws
// anywhere below the root layout: Crashlytics gets the error and the user gets
// a localized recovery screen whose button re-renders the route.
export const ErrorBoundary = RootErrorBoundary

// TanStack Query listens for browser online/focus events React Native never
// fires; bind its managers to expo-network and AppState before any query runs.
startQueryManagers()

const initializeSchema = createBootstrapStage(async () => {
  await runMigrations()
  // Before anything can replace the timetable: a task of an older version takes a
  // copy of its class while that class is still there.
  saveTaskOwnersAtStart()
  // Before a screen shows them: the order is the one of the version before.
  saveTaskPositionsAtStart()
  saveSubscriptionsAtStart()
})

const importStudentData = createBootstrapStage(async () => {
  await runLegacyMigration()
  // After the old app, whose hidden classes arrive as a text, and before the first
  // screen: it never shows a hidden class.
  startClassMarks()
})

// Sync needs QueryClient context and must mount after durable migration settles.
function StartupSync() {
  useStartupSync()
  return null
}

// Flushes queued server-side calendar deletions on startup, reconnect, and foreground.
function PendingCalendarDeletesRuntime() {
  usePendingCalendarDeletesRuntime()
  return null
}

// Fire the FCM-token-to-backend registration once at startup (Phase 06 Ship B /
// ADR 027), next to StartupSync and for the same reason: it wires the generated
// PUT mutation, which needs the QueryClient in context, so it is a mounted
// component rendering nothing rather than a top-level side effect. It requests
// notification permission, PUTs the assembled subscription DTO once a non-null
// token exists, and re-PUTs on token-refresh. Goes through the feature data/
// hook (@/features/notifications), never the generated client / @/db (B-3/B-4).
function NotificationRuntime() {
  useNotificationSyncRuntime()
  return null
}

// Tells the login server, at the next connection, about a sign-out made offline.
// It does nothing on a phone where nobody signed out.
function SessionEndingsRuntime() {
  useSessionEndings()
  return null
}

// Wire notification tap-through routing once (Phase 06 Ship C / ADR 028), beside
// NotificationRegistration and inside the rendered RootLayout tree so its effects
// fire after the <Stack> mounts — the cold-start tap navigates via the router,
// which needs the navigator mounted (design Decision 3). A foreground
// calendar_changed refetches (no nav); a background/cold-start tap refetches then
// routes to the affected event (NEW/EDIT) or the calendar (CANCEL). It reaches
// the calendar sync via @/features/calendar/data and @/firebase via the seam,
// never the generated client / @/db (B-1..B-4); it renders nothing.
function NotificationTapRouting() {
  useNotificationTapRouting()
  return null
}

// The opt-in local class reminders (expo-notifications, LOCAL only — remote
// push stays on @react-native-firebase/messaging above). Reconciles the
// device's `tc-class-reminder:*` notifications whenever the events, checklists,
// hidden events or reminder prefs change (an empty plan while the feature is
// off, so nothing is ever scheduled for a student who did not opt in), and
// routes a tap on one to the class details or Home. Needs the mounted <Stack>
// for the cold-start tap, like NotificationTapRouting; renders nothing.
function ClassRemindersRuntime() {
  useClassRemindersSync()
  useClassReminderTapRouting()
  return null
}

// The two app-lifetime Activity triggers (TIM-399 / ADR 049), mounted once
// alongside StartupSync and for the same reason its siblings are components: a
// hook needs a mounted tree, and this one renders nothing.
//   - useActivityForegroundRefresh: a background → active return refreshes
//     Activity passively (the five-minute window lives in the coordinator).
//   - useActivityOwnershipReconciliation: watches the held-calendar set,
//     deletes history for calendars that disappeared, and reopens the older-page
//     chain when one appears. The edge points Activity → calendar-sources
//     deliberately; the reverse would close a module require cycle (ADR 049 / D7).
// Unlike its siblings it needs no QueryClient — the coordinator issues its
// request through the mutator with no TanStack Query in between (TIM-397 D8) —
// but it is mounted here anyway so the startup wiring stays in one place. It
// reaches Activity through the feature barrel only, never @/db or the generated
// client (B-3).
function ActivityRuntime() {
  useActivityForegroundRefresh()
  useActivityOwnershipReconciliation()
  return null
}

// Publishes the home/lock screen widget snapshot for the app's lifetime. It
// reads the local schedule through the calendar, checklist and hidden-event
// seams, so it mounts after migrations and the legacy import have settled.
function WidgetRuntime() {
  useWidgetSnapshotSync()
  return null
}

// GestureHandlerRootView remains the outermost wrapper for the Expo runtime and
// the app's current and future owned gesture consumers. KeyboardProvider drives
// react-native-keyboard-controller's frame-by-frame keyboard values for
// KeyboardSafeActionLayout on iOS and Android edge-to-edge, so it wraps every
// screen (runtime.md → Native deps).
function NativeRoot({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={styles.root} {...touchesOfApp}>
      <KeyboardProvider>{children}</KeyboardProvider>
    </GestureHandlerRootView>
  )
}

// The account wraps every screen that may show it. Its return from the browser pushes a
// route, so it sits above the navigator and acts once that is mounted.
function AppProviders({ children }: { children: ReactNode }) {
  return (
    <AccountConnection>
      <WorkspaceProvider>{children}</WorkspaceProvider>
    </AccountConnection>
  )
}

export default function RootLayout() {
  const { t } = useTranslation()
  const colorScheme = useColorScheme()
  const resolvedScheme = colorScheme === "dark" ? "dark" : "light"
  const navTheme = buildNavTheme(resolvedScheme)
  // Every route opens as a pushed page unless it names a sheet or modal
  // preset below (route-presets.ts): no hand-tuned presentation keys here.
  const rootScreenOptions = {
    ...pageRoute(),
    ...buildCompactRootScreenOptions(Colors[resolvedScheme]),
    ...statusBarRoute(resolvedScheme),
    // Each screen sets its own title. Until then the bar would show the name of the
    // route, like "account/index".
    title: "",
  }
  useNativeColorSchemeSync(Colors[resolvedScheme].background)
  return (
    <NativeRoot>
      <BootstrapGate initialize={initializeSchema}>
        <DataRemovalGate>
          <EnvironmentRuntimeGate>
            <BootstrapGate initialize={importStudentData}>
              {/* The sync persister (ADR 013 / D8) restores the schools/groups query
          cache synchronously — no async restore gate / isRestoring handling; the
          existing splash already gates first paint and the cache is restored by
          the time queries run. */}
              <PersistQueryClientProvider
                client={queryClient}
                persistOptions={persistOptions}
              >
                <OtaUpdateRuntime />
                <MigrationReportRuntime />
                <StartupSync />
                <PendingCalendarDeletesRuntime />
                <ActivityRuntime />
                <WidgetRuntime />
                <NotificationRuntime />
                <NotificationTapRouting />
                <ClassRemindersRuntime />
                <LocaleSynchronizer />
                <AppProviders>
                  <SessionEndingsRuntime />
                  {/* Below the provider of the account, or it never sees one. */}
                  <SyncRuntime />
                  <NativeLayoutObserver />
                  <WorkspaceContinuityCoordinator />
                  <ThemeProvider value={navTheme}>
                    {/* Not style="auto": "auto" reads the DEVICE scheme, while the
                app may run a Settings theme override (C1) — light glyphs on
                the forced light theme would vanish. Derive from the resolved
                scheme instead. */}
                    <StatusBar
                      style={colorScheme === "dark" ? "light" : "dark"}
                    />
                    <Stack screenOptions={rootScreenOptions}>
                      <Stack.Screen
                        name="(tabs)"
                        options={{
                          headerShown: false,
                          title: t("common.back"),
                        }}
                      />
                      <Stack.Screen
                        name="profile"
                        options={{ headerShown: false }}
                      />
                      <Stack.Screen
                        name="more"
                        options={{ headerShown: false }}
                      />
                      <Stack.Screen
                        name="onboarding"
                        options={{ headerShown: false }}
                      />
                      {/* Replaces the spent onboarding journey (G3-C7): no swipe
                back on iOS, and the screen maps Android Back to its finish. */}
                      <Stack.Screen
                        name="calendar-import-result"
                        options={{ headerShown: false, gestureEnabled: false }}
                      />
                      <Stack.Screen name="appearance-settings" />
                      <Stack.Screen name="language-settings" />
                      <Stack.Screen name="developer" />
                      <Stack.Screen name="developer/gallery" />
                      <Stack.Screen name="developer/gallery/[story]" />
                      <Stack.Screen name="about" />
                      <Stack.Screen name="changelog" />
                      {/* The full-screen export-guide image, opened by tapping a guide
                page's image: a full-screen modal with the native Close. */}
                      <Stack.Screen
                        name="export-guide-image"
                        options={modalRoute()}
                      />
                      <Stack.Screen
                        name="changelog-sheet"
                        options={sheetRoute({
                          detent: "large",
                          android: "modal",
                        })}
                      />
                      {/* The display-timezone picker screen — a Stack sibling of (tabs),
                reached from Settings, mirroring appearance settings. Header
                shown for the accessible back affordance + the screen's own
                title. Deep-linkable: timecalendar-dev://timezone-settings. */}
                      <Stack.Screen name="timezone-settings" />
                      <Stack.Screen
                        name="timezone-chooser"
                        options={sheetRoute({
                          detent: "large",
                          android: "modal",
                        })}
                      />
                      <Stack.Screen
                        name="personal-event-form"
                        options={{
                          ...sheetRoute({
                            detent: "large",
                            android: "modal",
                          }),
                          // Its own Stack has the bar.
                          headerShown: false,
                        }}
                      />
                      {/* The standalone personal-events list, relocated off the Home tab
                (ADR 022 — the Home tab is now the today view). A Stack sibling of
                (tabs), reached from Settings, mirroring calendar management.
                Deep-linkable: timecalendar-dev://personal-events. */}
                      <Stack.Screen name="personal-events" />
                      {/* Header shown so the read-only details screen has the default
                accessible back affordance (the screen sets its localized title
                via its own <Stack.Screen options>). Deep-linkable:
                timecalendar-dev://event-details/<uid>. */}
                      <Stack.Screen name="event-details/[uid]" />
                      {/* Instant offline search over the local timetable, pushed
                from the Home header's search action. Header shown: the native
                search field lives in it. Deep-linkable:
                timecalendar-dev://search. */}
                      <Stack.Screen name="search" />
                      {/* The hidden-events management screen (Phase 05 Ship A) — a Stack
                sibling of (tabs), reached from Settings, where
                hide-by-name (no per-event details surface) is un-hideable.
                Header shown for the accessible back affordance + the screen's
                own title. Deep-linkable: timecalendar-dev://hidden-events. */}
                      <Stack.Screen name="hidden-events" />
                      {/* The global Tasks & exam countdown hub and its quick-add
                sheet — Stack siblings of (tabs), reached from Settings (and the
                reusable TasksHubSummaryCard). Deep-linkable:
                timecalendar-dev://tasks. */}
                      <Stack.Screen
                        name="tasks"
                        options={pageRoute({ largeTitle: true })}
                      />
                      <Stack.Screen
                        name="task-add"
                        options={sheetRoute({
                          detent: "large",
                          android: "modal",
                        })}
                      />
                      {/* Subject customization (F1-3): the "Matières & couleurs"
                manager, reached from Settings, and its editor sheet, opened
                from a manager row or the event-details Subject card.
                Deep-linkable: timecalendar-dev://subjects. */}
                      <Stack.Screen name="subjects" />
                      <Stack.Screen
                        name="subject-editor"
                        options={sheetRoute({
                          detent: "large",
                          android: "modal",
                        })}
                      />
                      {/* The Activity timeline — a Stack sibling of (tabs), reached from
                Settings. Deep-linkable: timecalendar-dev://activity. */}
                      <Stack.Screen name="activity" />
                      {/* The notification subscription preferences screen (Phase 06 Ship
                B) — a Stack sibling of (tabs), reached from Settings,
                mirroring appearance settings / hidden-events. Header shown for the
                accessible back affordance + the screen's own title.
                Deep-linkable: timecalendar-dev://notification-settings. */}
                      <Stack.Screen name="notification-settings" />
                      <Stack.Screen name="notification-frequency" />
                      <Stack.Screen name="notification-days-ahead" />
                      {/* The offline class-reminder settings and the iOS lead-time
                chooser, reached from the notification settings. */}
                      <Stack.Screen name="class-reminders" />
                      <Stack.Screen name="class-reminder-lead" />
                      <Stack.Screen
                        name="notification-days-custom"
                        options={sheetRoute({
                          detent: "medium",
                          android: "modal",
                        })}
                      />
                      <Stack.Screen
                        name="feedback"
                        options={sheetRoute({
                          detent: "large",
                          android: "modal",
                        })}
                      />
                      {/* The user-calendars management list ("Calendriers") and its
                per-calendar page (name, visibility, delete) — Stack siblings of
                (tabs), reached from the Settings summary. Deep-linkable:
                timecalendar-dev://user-calendars[/<id>]. */}
                      <Stack.Screen name="user-calendars" />
                      <Stack.Screen name="user-calendars/[id]" />
                      {/* The account screen and its sheets. Every file of
                src/app/account leaves for Home unless the account is offered
                (accountRoute). A plain page there needs no line here. */}
                      <Stack.Screen name="account/index" />
                      <Stack.Screen
                        name="account/joining"
                        options={sheetRoute({
                          detent: "large",
                          android: "modal",
                        })}
                      />
                      <Stack.Screen
                        name="account/differences"
                        options={sheetRoute({
                          detent: "large",
                          android: "modal",
                        })}
                      />
                      <Stack.Screen
                        name="account/sign-out"
                        options={sheetRoute({
                          detent: "large",
                          android: "modal",
                        })}
                      />
                      <Stack.Screen
                        name="account/delete"
                        options={sheetRoute({
                          detent: "large",
                          android: "modal",
                        })}
                      />
                      {/* The dev-only import deep-link target (ADR 030) — a Stack sibling
                of (tabs), the E2E seam that makes the app durably hold a seeded
                calendar token so real synced data renders. Headerless (it self-
                routes to /calendar on success). The screen is runtime-gated on
                the app variant (it leaves for Home in production); the route
                file still ships in the prod bundle. Deep-linkable:
                timecalendar-dev://dev-import?token=<token>. */}
                      <Stack.Screen
                        name="dev-import"
                        options={{ headerShown: false }}
                      />
                      {/* Dev-only deterministic screenshot showcase seeder. Always
                runtime-gated on isDevVariant() so it leaves for Home in
                production builds. Deep-linkable:
                timecalendar-dev://dev-screenshot?locale=fr&theme=light&screen=home. */}
                      <Stack.Screen
                        name="dev-screenshot"
                        options={{ headerShown: false }}
                      />
                    </Stack>
                    {/* Renders nothing: fades the native splash out (or cuts it under
              reduced motion) once the gates above have settled. */}
                    <SplashScreen />
                  </ThemeProvider>
                </AppProviders>
              </PersistQueryClientProvider>
            </BootstrapGate>
          </EnvironmentRuntimeGate>
        </DataRemovalGate>
      </BootstrapGate>
    </NativeRoot>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
})
