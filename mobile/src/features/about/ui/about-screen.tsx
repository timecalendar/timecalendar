import * as Linking from "expo-linking"
import { Stack } from "expo-router"
import * as WebBrowser from "expo-web-browser"
import type { TFunction } from "i18next"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
  NativeList,
  NativeListAlert,
  NativeListHeader,
  NativeListRow,
  type NativeListRowProps,
  NativeListSection,
} from "@/components/chrome"
import {
  readApplicationInfo,
  readUpdateInfo,
  type UpdateInfo,
} from "@/features/about/data"
import { recordUnknownError } from "@/firebase"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"

const UNKNOWN_VALUE = "—"
const PRIVACY_URLS = {
  fr: "https://timecalendar.app/privacy-policy",
  en: "https://timecalendar.app/privacy-policy/en",
} as const
const CONTACT_URL = "mailto:hello@timecalendar.app"
const SAMUEL_URL = "https://www.samuelprak.fr/"
const EDDY_URL = "https://www.eddymonnot.com/"

export function privacyUrlForLanguage(language: string): string {
  return language.toLowerCase().startsWith("fr")
    ? PRIVACY_URLS.fr
    : PRIVACY_URLS.en
}

function formatUpdatePublishedAt(
  date: Date,
  locale: string,
  uses24HourClock: boolean | null,
): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    ...(uses24HourClock === null ? {} : { hour12: !uses24HourClock }),
  }).format(date)
}

function buildUpdateRows(
  info: UpdateInfo,
  t: TFunction,
  locale: string,
  uses24HourClock: boolean | null,
): readonly NativeListRowProps[] {
  const rows: NativeListRowProps[] = [
    {
      kind: "value",
      label: t("about.updates.update"),
      value:
        info.update.kind === "ota"
          ? info.update.id
          : t("about.updates.embedded"),
      testID: "about-update",
    },
  ]
  if (info.update.kind === "ota" && info.update.createdAt !== null) {
    rows.push({
      kind: "value",
      label: t("about.updates.published"),
      value: formatUpdatePublishedAt(
        info.update.createdAt,
        locale,
        uses24HourClock,
      ),
      testID: "about-update-published",
    })
  }
  rows.push(
    {
      kind: "value",
      label: t("about.updates.channel"),
      value:
        info.channel.kind === "off"
          ? t("about.updates.off")
          : info.channel.kind === "named"
            ? info.channel.name
            : UNKNOWN_VALUE,
      testID: "about-channel",
    },
    {
      kind: "value",
      label: t("about.updates.runtimeVersion"),
      value:
        info.runtimeVersion.kind === "known"
          ? info.runtimeVersion.value
          : UNKNOWN_VALUE,
      testID: "about-runtime-version",
    },
  )
  return rows
}

function formatApplicationInfo(t: TFunction): string {
  const info = readApplicationInfo()
  switch (info.kind) {
    case "versionAndBuild":
      return t("about.version.versionAndBuild", info)
    case "versionOnly":
      return t("about.version.versionOnly", info)
    case "buildOnly":
      return t("about.version.buildOnly", info)
    case "unavailable":
      return t("about.version.unavailable")
  }
}

export function AboutScreen() {
  const { t, i18n } = useTranslation()
  const uses24HourClock = useUses24HourClock()
  const [linkFailed, setLinkFailed] = useState(false)
  const versionValue = formatApplicationInfo(t)
  const updateRows = buildUpdateRows(
    readUpdateInfo(),
    t,
    i18n.language,
    uses24HourClock,
  )
  const openLink = async (
    context: string,
    action: () => Promise<unknown>,
  ): Promise<void> => {
    setLinkFailed(false)
    try {
      await action()
    } catch (error) {
      recordUnknownError(error, context)
      setLinkFailed(true)
    }
  }
  // Two groups, never a run of one-row sections: the app's own pages and
  // contacts, then the people behind it. Rows that leave the app (a web page,
  // the mail app) carry the external-link cue.
  const sections: readonly {
    key: string
    title: string
    rows: readonly NativeListRowProps[]
  }[] = [
    {
      key: "app",
      title: t("about.section.app"),
      rows: [
        {
          kind: "navigation",
          icon: { ios: "sparkles", android: "history" },
          label: t("about.changelog.label"),
          hint: t("about.changelog.hint"),
          href: "/changelog",
          testID: "about-changelog",
        },
        {
          kind: "action",
          icon: { ios: "hand.raised", android: "privacy_tip" },
          label: t("about.privacy.label"),
          hint: t("about.privacy.hint"),
          accessory: "external",
          testID: "about-privacy",
          onPress: () =>
            void openLink("about/open-privacy", () =>
              WebBrowser.openBrowserAsync(privacyUrlForLanguage(i18n.language)),
            ),
        },
        {
          kind: "action",
          icon: { ios: "envelope", android: "mail" },
          label: t("about.contact.label"),
          value: t("about.contact.value"),
          hint: t("about.contact.hint"),
          accessory: "external",
          testID: "about-contact",
          onPress: () =>
            void openLink("about/open-contact", () =>
              Linking.openURL(CONTACT_URL),
            ),
        },
      ],
    },
    {
      key: "developers",
      title: t("about.section.developers"),
      rows: [
        {
          kind: "action",
          icon: { ios: "person", android: "person" },
          label: t("about.developer.samuel"),
          hint: t("about.developer.hint", {
            name: t("about.developer.samuel"),
          }),
          accessory: "external",
          testID: "about-developer-samuel",
          onPress: () =>
            void openLink("about/open-developer", () =>
              WebBrowser.openBrowserAsync(SAMUEL_URL),
            ),
        },
        {
          kind: "action",
          icon: { ios: "person", android: "person" },
          label: t("about.developer.eddy"),
          hint: t("about.developer.hint", {
            name: t("about.developer.eddy"),
          }),
          accessory: "external",
          testID: "about-developer-eddy",
          onPress: () =>
            void openLink("about/open-developer", () =>
              WebBrowser.openBrowserAsync(EDDY_URL),
            ),
        },
      ],
    },
    {
      key: "version",
      title: t("about.section.version"),
      rows: updateRows,
    },
  ]

  return (
    <>
      <Stack.Screen options={{ title: t("about.title") }} />
      <NativeList>
        <NativeListHeader
          title={t("app.name")}
          tagline={t("about.blurb.access")}
          caption={versionValue}
          testID="about-readable-copy"
          captionTestID="about-version"
        />
        {linkFailed ? (
          <NativeListAlert
            title={t("errors.openLinkTitle")}
            message={t("about.linkError")}
            testID="about-link-error-section"
            messageTestID="about-link-error"
          />
        ) : null}
        {sections.map((section) => (
          <NativeListSection
            key={section.key}
            title={section.title}
            testID={`about-section-${section.key}`}
          >
            {section.rows.map((row) => (
              <NativeListRow key={row.testID} {...row} />
            ))}
          </NativeListSection>
        ))}
      </NativeList>
    </>
  )
}
