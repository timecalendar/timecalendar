import { siteUrl } from "./env"

export const SITE_NAME = "TimeCalendar"
export const LOGO_PATH = "/assets/images/logo.png"

type Meta = Record<string, string>

export type SeoInput = {
  title: string
  description: string
  /** Defaults to `title`. */
  ogTitle?: string
  keywords?: readonly string[]
  /** Absolute image URL; defaults to the site logo. Pass null for none. */
  image?: string | null
  imageAlt?: string
  imageSize?: { width: number; height: number }
  /** Absolute URL of the page, for og:url. */
  url?: string
  locale?: string
  twitterCard?: "summary" | "summary_large_image"
}

/** The <head> meta of a page: title, description, Open Graph and Twitter cards. */
export const seoMeta = ({
  title,
  description,
  ogTitle = title,
  keywords,
  image = siteUrl(LOGO_PATH),
  imageAlt,
  imageSize,
  url,
  locale,
  twitterCard = "summary_large_image",
}: SeoInput): Meta[] => [
  { title },
  { name: "description", content: description },
  ...(keywords ? [{ name: "keywords", content: keywords.join(",") }] : []),
  { property: "og:title", content: ogTitle },
  { property: "og:description", content: description },
  { property: "og:type", content: "website" },
  { property: "og:site_name", content: SITE_NAME },
  ...(locale ? [{ property: "og:locale", content: locale }] : []),
  ...(url ? [{ property: "og:url", content: url }] : []),
  ...(image
    ? [
        { property: "og:image", content: image },
        ...(imageSize
          ? [
              { property: "og:image:width", content: String(imageSize.width) },
              {
                property: "og:image:height",
                content: String(imageSize.height),
              },
            ]
          : []),
        ...(imageAlt ? [{ property: "og:image:alt", content: imageAlt }] : []),
        { name: "twitter:image", content: image },
      ]
    : []),
  { name: "twitter:card", content: twitterCard },
  { name: "twitter:title", content: ogTitle },
  { name: "twitter:description", content: description },
]

/** A canonical link plus hreflang alternates, as <link> tags. */
export const canonicalLinks = (
  canonical: string,
  languages?: Record<string, string>,
) => [
  { rel: "canonical", href: canonical },
  ...Object.entries(languages ?? {}).map(([hrefLang, href]) => ({
    rel: "alternate",
    hrefLang,
    href,
  })),
]
