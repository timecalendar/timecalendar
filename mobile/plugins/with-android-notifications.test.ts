import withAndroidNotifications from "./with-android-notifications"

const { applyChannelCreation, applyNotificationMetaData, renderResourceFile } =
  withAndroidNotifications

const SAMPLE_MAIN_APPLICATION = `package fr.samuelprak.timecalendar

import android.app.Application

class MainApplication : Application(), ReactApplication {
  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
    ApplicationLifecycleDispatcher.onApplicationCreate(this)
  }
}
`

type MetaData = { $: Record<string, string> }

const sampleManifest = (metaData: MetaData[] = []) => ({
  manifest: {
    $: { "xmlns:android": "http://schemas.android.com/apk/res/android" },
    application: [{ $: {}, "meta-data": metaData }],
  },
})

describe("withAndroidNotifications", () => {
  it("declares the FCM default icon, color and schedule_changes channel", () => {
    const manifest = applyNotificationMetaData(sampleManifest())

    expect(manifest.manifest.$["xmlns:tools"]).toBe(
      "http://schemas.android.com/tools",
    )
    expect(manifest.manifest.application[0]["meta-data"]).toEqual([
      {
        $: {
          "android:name":
            "com.google.firebase.messaging.default_notification_icon",
          "android:resource": "@drawable/notification_icon",
          "tools:replace": "android:resource",
        },
      },
      {
        $: {
          "android:name":
            "com.google.firebase.messaging.default_notification_color",
          "android:resource": "@color/notification_icon_color",
          "tools:replace": "android:resource",
        },
      },
      {
        $: {
          "android:name":
            "com.google.firebase.messaging.default_notification_channel_id",
          "android:value": "schedule_changes",
          "tools:replace": "android:value",
        },
      },
      {
        $: {
          "android:name":
            "expo.modules.notifications.default_notification_icon",
          "android:resource": "@drawable/notification_icon",
        },
      },
      {
        $: {
          "android:name":
            "expo.modules.notifications.default_notification_color",
          "android:resource": "@color/notification_icon_color",
        },
      },
    ])
  })

  it("removes the expo-notifications FCM service so RNFB owns remote push", () => {
    const manifest = applyNotificationMetaData(sampleManifest())
    const twice = applyNotificationMetaData(manifest)

    expect(
      (twice.manifest.application[0] as unknown as { service?: MetaData[] })
        .service,
    ).toEqual([
      {
        $: {
          "android:name":
            "expo.modules.notifications.service.ExpoFirebaseMessagingService",
          "tools:node": "remove",
        },
      },
    ])
  })

  it("replaces an existing entry instead of duplicating it", () => {
    const manifest = applyNotificationMetaData(
      sampleManifest([
        {
          $: {
            "android:name":
              "com.google.firebase.messaging.default_notification_icon",
            "android:resource": "@drawable/notification_icon",
          },
        },
      ]),
    )
    const twice = applyNotificationMetaData(manifest)

    expect(twice.manifest.application[0]["meta-data"]).toHaveLength(5)
  })

  it("creates the channel natively right after super.onCreate()", () => {
    const transformed = applyChannelCreation(SAMPLE_MAIN_APPLICATION)

    expect(transformed).toMatch(
      /super\.onCreate\(\)\n {4}createTimeCalendarNotificationChannels\(\)\n/,
    )
    expect(transformed).toContain('"schedule_changes"')
    expect(transformed).toContain(
      "getString(R.string.notification_channel_schedule_changes_name)",
    )
    expect(transformed).toContain(
      "android.app.NotificationManager.IMPORTANCE_DEFAULT",
    )
    expect(transformed.trimEnd().endsWith("}")).toBe(true)
    expect(applyChannelCreation(transformed)).toBe(transformed)
  })

  it("fails loudly when MainApplication has no onCreate", () => {
    expect(() =>
      applyChannelCreation("class MainApplication : Application() {\n}\n"),
    ).toThrow(/could not locate super\.onCreate\(\)/)
  })

  it("renders escaped channel strings and the brand tint", () => {
    const xml = renderResourceFile(
      { name: "Changements d'emploi du temps", description: "A & B" },
      { withColor: true },
    )

    expect(xml).toContain(
      '<color name="notification_icon_color">#E91E63</color>',
    )
    expect(xml).toContain(
      '<string name="notification_channel_schedule_changes_name">Changements d\\\'emploi du temps</string>',
    )
    expect(xml).toContain("A &amp; B")
    expect(
      renderResourceFile({ name: "a", description: "b" }, { withColor: false }),
    ).not.toContain("<color")
  })
})
