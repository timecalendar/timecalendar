import Image from "next/image"
import Link from "next/link"
import type { PropsWithChildren, ReactNode } from "react"
import googlePlayImg from "modules/home/assets/google_play.png"
import appStoreImg from "modules/home/assets/app_store.png"

export type PrivacyPolicyLanguage = "fr" | "en"

export const PRIVACY_POLICY_PATHS: Record<PrivacyPolicyLanguage, string> = {
  fr: "/privacy-policy",
  en: "/privacy-policy/en",
}

export const CONTACT_EMAIL = "hello@timecalendar.app"

const copy = {
  fr: {
    title: "Politique de confidentialité",
    updated: "Dernière mise à jour : 10 décembre 2026",
    switchLabel: "Read in English",
    appStoreAlt: "Télécharger dans l'App Store",
    googlePlayAlt: "Disponible sur Google Play",
  },
  en: {
    title: "Privacy policy",
    updated: "Last updated: December 10, 2026",
    switchLabel: "Lire en français",
    appStoreAlt: "Download on the App Store",
    googlePlayAlt: "Get it on Google Play",
  },
} as const

export function PrivacyPolicyLayout({
  lang,
  children,
}: PropsWithChildren<{ lang: PrivacyPolicyLanguage }>) {
  const text = copy[lang]
  const otherLang: PrivacyPolicyLanguage = lang === "fr" ? "en" : "fr"

  return (
    <div lang={lang} className="container mx-auto px-4 py-8">
      <div className="max-w-4xl mx-auto">
        <div className="mt-4 flex flex-wrap items-baseline justify-between gap-4">
          <h1 className="text-3xl font-bold">{text.title}</h1>
          <Link
            href={PRIVACY_POLICY_PATHS[otherLang]}
            hrefLang={otherLang}
            className="text-blue-600 hover:text-blue-800 underline"
          >
            {text.switchLabel}
          </Link>
        </div>
        <p className="mt-2 text-sm text-gray-500">{text.updated}</p>

        <div className="mt-4 mb-6 flex space-x-2">
          <a
            href="https://apps.apple.com/app/timecalendar/id1479613630"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Image alt={text.appStoreAlt} src={appStoreImg} height={50} />
          </a>
          <a
            href="https://play.google.com/store/apps/details?id=fr.samuelprak.timecalendar"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Image alt={text.googlePlayAlt} src={googlePlayImg} height={50} />
          </a>
        </div>

        <div className="space-y-8 text-gray-700 leading-relaxed">
          {children}
        </div>
      </div>
    </div>
  )
}

export function Section({
  id,
  title,
  children,
}: PropsWithChildren<{ id: string; title: string }>) {
  return (
    <section id={id} className="scroll-mt-24 space-y-3">
      <h2 className="text-xl font-semibold text-gray-900">{title}</h2>
      {children}
    </section>
  )
}

export function List({ children }: PropsWithChildren) {
  return <ul className="list-disc ml-6 space-y-2">{children}</ul>
}

export function ExternalLink({
  href,
  children,
}: {
  href: string
  children: ReactNode
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-blue-600 hover:text-blue-800 underline"
    >
      {children}
    </a>
  )
}

export function ContactEmail() {
  return (
    <a
      href={`mailto:${CONTACT_EMAIL}`}
      className="text-blue-600 hover:text-blue-800 underline"
    >
      {CONTACT_EMAIL}
    </a>
  )
}
