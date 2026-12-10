import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

// Mirrors app.config.ts BLOCKED_ANDROID_PERMISSIONS: each must either be
// absent from the app manifest or carry tools:node="remove".
const BLOCKED_PERMISSIONS = [
  "android.permission.RECORD_AUDIO",
  "android.permission.READ_PHONE_STATE",
  "android.permission.READ_EXTERNAL_STORAGE",
  "android.permission.WRITE_EXTERNAL_STORAGE",
  "android.permission.MANAGE_EXTERNAL_STORAGE",
  "android.permission.READ_MEDIA_IMAGES",
  "android.permission.READ_MEDIA_VIDEO",
  "android.permission.READ_MEDIA_AUDIO",
  "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
  "android.permission.ACCESS_MEDIA_LOCATION",
  "android.permission.SYSTEM_ALERT_WINDOW",
  "android.permission.ACCESS_COARSE_LOCATION",
  "android.permission.ACCESS_FINE_LOCATION",
  "android.permission.ACCESS_BACKGROUND_LOCATION",
  "android.permission.READ_CONTACTS",
  "android.permission.WRITE_CONTACTS",
  "android.permission.SCHEDULE_EXACT_ALARM",
  "android.permission.USE_EXACT_ALARM",
  "android.permission.USE_FULL_SCREEN_INTENT",
  "android.permission.FOREGROUND_SERVICE",
  "android.permission.USE_BIOMETRIC",
  "android.permission.USE_FINGERPRINT",
  "android.permission.ACCESS_WIFI_STATE",
  "com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE",
  "com.google.android.gms.permission.AD_ID",
]
const REQUIRED_PERMISSIONS = [
  "android.permission.CAMERA",
  "android.permission.POST_NOTIFICATIONS",
]
const NOTIFICATION_META_DATA = {
  "com.google.firebase.messaging.default_notification_icon":
    'android:resource="@drawable/notification_icon"',
  "com.google.firebase.messaging.default_notification_color":
    'android:resource="@color/notification_icon_color"',
  "com.google.firebase.messaging.default_notification_channel_id":
    'android:value="schedule_changes"',
}

const tagsNamed = (manifest, tag, name) =>
  manifest
    .match(new RegExp(`<${tag}\\b[^>]*>`, "g"))
    ?.filter((element) => element.includes(`android:name="${name}"`)) ?? []

export const verifyAndroidManifestCompliance = (manifest) => {
  for (const permission of BLOCKED_PERMISSIONS) {
    for (const element of tagsNamed(manifest, "uses-permission", permission)) {
      assert.match(
        element,
        /tools:node="remove"/,
        `${permission} must be blocked (tools:node="remove")`,
      )
    }
  }
  for (const permission of REQUIRED_PERMISSIONS) {
    for (const element of tagsNamed(manifest, "uses-permission", permission)) {
      assert.doesNotMatch(
        element,
        /tools:node="remove"/,
        `${permission} is required and must not be blocked`,
      )
    }
  }
  assert.ok(
    tagsNamed(
      manifest,
      "uses-permission",
      "android.permission.POST_NOTIFICATIONS",
    ).length > 0,
    "Generated Android manifest must request POST_NOTIFICATIONS",
  )
  for (const [name, attribute] of Object.entries(NOTIFICATION_META_DATA)) {
    const [element] = tagsNamed(manifest, "meta-data", name)
    assert.ok(element, `Generated Android manifest must declare ${name}`)
    assert.ok(element.includes(attribute), `${name} must set ${attribute}`)
  }
  return { blockedPermissions: BLOCKED_PERMISSIONS.length }
}

export const verifyNotificationChannelCreation = (mainApplication) => {
  assert.match(
    mainApplication,
    /super\.onCreate\(\)\s*\n\s*createTimeCalendarNotificationChannels\(\)/,
    "MainApplication.onCreate must create the notification channels",
  )
  assert.ok(
    mainApplication.includes('"schedule_changes"'),
    "MainApplication must create the schedule_changes channel",
  )
}

export const verifyReleaseDebugSymbols = (buildGradle) => {
  assert.match(
    buildGradle,
    /release\s*\{\s*ndk\s*\{\s*debugSymbolLevel = 'FULL'/,
    "Release build type must ship FULL native debug symbols",
  )
}

export const verifyAndroidContract = ({ manifest, gradleProperties }) => {
  const activity = manifest.match(
    /<activity\b[^>]*android:name="\.MainActivity"[^>]*>/,
  )?.[0]
  assert.ok(activity, "Generated Android manifest must contain .MainActivity")
  assert.doesNotMatch(
    activity,
    /android:screenOrientation="portrait"/,
    "MainActivity must not be locked to portrait",
  )
  assert.doesNotMatch(
    manifest,
    /android:resizeableActivity="false"/,
    "Application must not disable Android window resizing",
  )
  assert.match(
    gradleProperties,
    /^android\.minSdkVersion=24$/m,
    "Generated Android minimum SDK must remain 24",
  )
  return { minSdkVersion: 24, orientation: "unlocked", resizeable: true }
}

export const verifyGeneratedAndroidProject = (androidRoot) => {
  const manifest = fs.readFileSync(
    path.join(androidRoot, "app/src/main/AndroidManifest.xml"),
    "utf8",
  )
  const result = verifyAndroidContract({
    manifest,
    gradleProperties: fs.readFileSync(
      path.join(androidRoot, "gradle.properties"),
      "utf8",
    ),
  })
  console.log(`android.minSdkVersion=${result.minSdkVersion}`)
  console.log(`MainActivity orientation=${result.orientation}`)
  console.log(`Application resizeable=${result.resizeable}`)

  const { blockedPermissions } = verifyAndroidManifestCompliance(manifest)
  console.log(`Blocked permissions verified=${blockedPermissions}`)

  const res = path.join(androidRoot, "app/src/main/res")
  for (const density of ["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"]) {
    const icon = path.join(res, `drawable-${density}`, "notification_icon.png")
    assert.ok(fs.existsSync(icon), `Notification icon is missing at ${icon}`)
  }
  for (const folder of ["values", "values-fr"]) {
    const strings = path.join(res, folder, "timecalendar_notifications.xml")
    assert.ok(
      fs.existsSync(strings) &&
        fs
          .readFileSync(strings, "utf8")
          .includes("notification_channel_schedule_changes_name"),
      `${strings} must name the schedule_changes channel`,
    )
  }
  console.log("Notification icon/color/channel=present")

  const javaRoot = path.join(androidRoot, "app/src/main/java")
  const mainApplication = fs
    .readdirSync(javaRoot, { recursive: true })
    .find((file) => String(file).endsWith("MainApplication.kt"))
  assert.ok(mainApplication, "Generated MainApplication.kt is missing")
  verifyNotificationChannelCreation(
    fs.readFileSync(path.join(javaRoot, String(mainApplication)), "utf8"),
  )
  console.log("schedule_changes channel creation=present")

  verifyReleaseDebugSymbols(
    fs.readFileSync(path.join(androidRoot, "app/build.gradle"), "utf8"),
  )
  console.log("Release debugSymbolLevel=FULL")
}

const runSelfTest = () => {
  const valid = {
    manifest:
      '<manifest><application><activity android:name=".MainActivity" android:exported="true"></activity></application></manifest>',
    gradleProperties: "android.minSdkVersion=24\n",
  }
  assert.deepEqual(verifyAndroidContract(valid), {
    minSdkVersion: 24,
    orientation: "unlocked",
    resizeable: true,
  })
  assert.throws(
    () =>
      verifyAndroidContract({
        ...valid,
        manifest: valid.manifest.replace(
          'android:exported="true"',
          'android:screenOrientation="portrait"',
        ),
      }),
    /must not be locked to portrait/,
  )
  assert.throws(
    () =>
      verifyAndroidContract({
        ...valid,
        manifest: valid.manifest.replace(
          "<application",
          '<application android:resizeableActivity="false"',
        ),
      }),
    /must not disable Android window resizing/,
  )
  assert.throws(
    () => verifyAndroidContract({ ...valid, gradleProperties: "" }),
    /minimum SDK must remain 24/,
  )

  const compliantManifest = `<manifest xmlns:tools="http://schemas.android.com/tools">
  <uses-permission android:name="android.permission.CAMERA"/>
  <uses-permission android:name="android.permission.POST_NOTIFICATIONS"/>
  <uses-permission android:name="android.permission.RECORD_AUDIO" tools:node="remove"/>
  <application>
    <meta-data android:name="com.google.firebase.messaging.default_notification_icon" android:resource="@drawable/notification_icon" tools:replace="android:resource"/>
    <meta-data android:name="com.google.firebase.messaging.default_notification_color" android:resource="@color/notification_icon_color" tools:replace="android:resource"/>
    <meta-data android:name="com.google.firebase.messaging.default_notification_channel_id" android:value="schedule_changes" tools:replace="android:value"/>
  </application>
</manifest>`
  verifyAndroidManifestCompliance(compliantManifest)
  assert.throws(
    () =>
      verifyAndroidManifestCompliance(
        compliantManifest.replace(
          'android.permission.RECORD_AUDIO" tools:node="remove"',
          'android.permission.RECORD_AUDIO"',
        ),
      ),
    /RECORD_AUDIO must be blocked/,
  )
  assert.throws(
    () =>
      verifyAndroidManifestCompliance(
        compliantManifest.replace(
          'android.permission.CAMERA"',
          'android.permission.CAMERA" tools:node="remove"',
        ),
      ),
    /CAMERA is required/,
  )
  assert.throws(
    () =>
      verifyAndroidManifestCompliance(
        compliantManifest.replace(
          'android:value="schedule_changes"',
          'android:value="fcm_fallback_notification_channel"',
        ),
      ),
    /default_notification_channel_id must set/,
  )
  assert.throws(
    () =>
      verifyAndroidManifestCompliance(
        compliantManifest.replace(
          /<meta-data[^>]*default_notification_icon[^>]*>/,
          "",
        ),
      ),
    /must declare com\.google\.firebase\.messaging\.default_notification_icon/,
  )

  verifyNotificationChannelCreation(
    'super.onCreate()\n    createTimeCalendarNotificationChannels()\n  "schedule_changes"',
  )
  assert.throws(
    () => verifyNotificationChannelCreation("super.onCreate()\n"),
    /must create the notification channels/,
  )
  verifyReleaseDebugSymbols(
    "release {\n    ndk {\n        debugSymbolLevel = 'FULL'\n    }\n}",
  )
  assert.throws(
    () => verifyReleaseDebugSymbols("release {\n}"),
    /FULL native debug symbols/,
  )
  console.log("Android device-contract parser self-test passed")
}

const isEntryPoint = process.argv[1] === fileURLToPath(import.meta.url)
if (isEntryPoint) {
  if (process.argv[2] === "--self-test") runSelfTest()
  else {
    assert.ok(
      process.argv[2],
      "Usage: assert-android-device-contract.mjs <android-root>",
    )
    verifyGeneratedAndroidProject(path.resolve(process.argv[2]))
  }
}
