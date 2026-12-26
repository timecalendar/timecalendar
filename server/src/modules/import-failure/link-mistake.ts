import {
  ImportFailure,
  ImportFailureReason as Reason,
  TimetableSoftware as Software,
} from "modules/import-failure/import-failure.model"
import {
  SCHOOL_SITES,
  type SiteSoftware,
} from "modules/import-failure/school-sites"
import { isLoginCode } from "modules/shared/http/login-code"

/** Longer than every link a school makes: the text is not searched. */
export const LINK_MAX_LENGTH = 4_000

/** The addresses that give a calendar, whatever the rest of the path says. */
const EXPORT_PATH =
  /\.(?:ics|ical|shu)$|_cal\.jsp$|\/(?:ics|ical|icalendar|feed|export)\b|ical|QrCodeServlet/i

const ADE_EXPORT =
  /\/(?:jsp\/custom\/modules\/plannings|ics\d?)\/(?:anonymous_cal|direct_cal)\.jsp/i

const ADE_SHORT_LINK = /\/plannings\/[^/?]*\.shu/i

const PAGES: readonly [RegExp, Reason][] = [
  [/^\/portal(?:\/|$)/i, Reason.AdePageNew],
  [
    /^\/(?:ade\/)?direct(?:\/(?:index|myplanning)\.jsp|\/)?$|\/jsp\/standard\/(?:index|gui|direct_planning)|\/standard\/gui\/|^\/direct\/gwtdirectplanning/i,
    Reason.AdePageOld,
  ],
  [
    /^(?:\/[\w-]+)?\/(?:mobile\.)?(?:etudiant|invite|enseignant|parent)\/?$/i,
    Reason.HyperplanningPage,
  ],
  [
    /\/index\.php\/(?:m\/)?(?:apprenant|login|parametres)|\/index\.php\/planning\/?$/i,
    Reason.YpareoPage,
  ],
  [/\/cas\/login|\/idp\/profile\/|\/saml2?\//i, Reason.LoginPage],
]

const PAGE_OF_SOFTWARE: Record<SiteSoftware, Reason> = {
  [Software.AdeNew]: Reason.AdePageNew,
  [Software.AdeOld]: Reason.AdePageOld,
  [Software.Celcat]: Reason.CelcatPage,
  [Software.Hyperplanning]: Reason.HyperplanningPage,
  [Software.Ypareo]: Reason.YpareoPage,
}

const SOFTWARE_OF_PAGE: Partial<Record<Reason, SiteSoftware>> =
  Object.fromEntries(
    Object.entries(PAGE_OF_SOFTWARE).map(([software, reason]) => [
      reason,
      software as SiteSoftware,
    ]),
  )

const parseLink = (text: string) => {
  try {
    const url = new URL(text.trim())
    return /^(?:https?|webcal):$/.test(url.protocol) && url.hostname
      ? url
      : undefined
  } catch {
    return undefined
  }
}

export const schoolSiteOf = (text: string) =>
  SCHOOL_SITES[parseLink(text)?.hostname ?? ""]

/** The page a link opens, from its path and the names of its parameters. */
const pageOf = (url: URL): Reason | undefined => {
  const names = new Set(
    [...url.searchParams.keys()].map((name) => name.toLowerCase()),
  )
  if (EXPORT_PATH.test(url.pathname) || [...names].join(" ").includes("ical"))
    return undefined

  const software = SCHOOL_SITES[url.hostname]?.software
  if (/\/cal(?:endar)?\/?$/i.test(url.pathname) && names.has("vt"))
    return Reason.CelcatPage
  const page = PAGES.find(([path]) => path.test(url.pathname))?.[1]
  // An address of the old ADE still opens the new one at some schools.
  if (page === Reason.AdePageOld && software === Software.AdeNew)
    return Reason.AdePageNew
  if (page) return page
  if (names.has("ticket")) return Reason.LoginPage
  if (software && /^\/(?:calendar\/?(?:default\.aspx)?)?$/i.test(url.pathname))
    return PAGE_OF_SOFTWARE[software]
  return undefined
}

/** The timetable software behind an address, when the address tells it. */
export const softwareOfAddress = (
  address: string | null,
): SiteSoftware | undefined => {
  const url = parseLink(address ?? "")
  const page = url && pageOf(url)
  return page && SOFTWARE_OF_PAGE[page]
}

/** How many different links a text holds. A link inside another one is not one more. */
const countLinks = (text: string) =>
  new Set(
    text.split(/\s+/).filter((part) => /^(?:https?|webcal):\/\//i.test(part)),
  ).size

const reasonOf = (pasted: string): Reason | undefined => {
  if (isLoginCode(pasted)) return Reason.LoginCode
  if (!pasted) return Reason.Empty
  if (pasted.length > LINK_MAX_LENGTH || /^begin:vcal/i.test(pasted))
    return Reason.NotALink
  if (countLinks(pasted) > 1) return Reason.TwoLinks

  // The school never receives what follows a "#".
  const text = pasted.replace(/#[^]*$/, "")
  if (/\/plannings\/\.shu/i.test(text)) return Reason.AdeLinkTooEarly

  const url = parseLink(text)
  const page = url && pageOf(url)
  if (page) return page

  if (ADE_EXPORT.test(text)) {
    if (
      /[?&](?:data=null|resources=(?:|undefined|null|-\d+))(?:[&#]|$)/i.test(
        text,
      )
    )
      return Reason.NothingSelected
    if (/_cal\.jsp\??$/i.test(text)) return Reason.CutLink
    // One with other codes than "%2C" is for the school to read.
    const token = /_cal\.jsp\?data=([0-9a-f]*)(?![0-9a-f]|%(?!2c))/i.exec(
      text,
    )?.[1]
    if (token !== undefined && (token.length < 32 || token.length % 32))
      return Reason.CutLink
  }
  if (
    /^[^?#]*\.(?:pdf|png|jpe?g|docx?|xlsx?)(?:\?|$)|\/\/(?:docs\.google\.com\/(?:document|spreadsheets|presentation|forms)|drive\.google\.com\/(?:file|drive|open))\b/i.test(
      text,
    )
  )
    return Reason.Document
  // The makers of QR codes, whose own code was scanned.
  if (/\/\/(?:esc\.gg|qrto\.org\/\w\w-unready|scan(?:ned)?\.page)/i.test(text))
    return Reason.NotACalendar
  if (!url?.hostname.includes(".")) return Reason.NotALink
  return undefined
}

/** What a page of ADE needs to open the same timetable again. */
const PAGE_PARAMETERS = ["encryptedUrl", "data", "resources", "projectId"]

/**
 * The page where the student was. Only what it needs is kept, so that opening
 * it signs nobody out and gives it nothing else that was pasted.
 */
const reopen = (url: URL) => {
  if (!/^https?:$/.test(url.protocol)) return null
  const page = new URL(url.origin)
  // Some sites write the session of the student in the path.
  page.pathname = url.pathname.replace(/;[^/]*/g, "")
  for (const name of PAGE_PARAMETERS) {
    const value = url.searchParams.get(name)
    if (value && /^[\w,.=+/-]+$/.test(value)) page.searchParams.set(name, value)
  }
  return page.href
}

/** Two links without a space between them. Read once it failed too. */
export const isTwoGluedLinks = (text: string) =>
  /^\s*https?:\/\/.*[^=/_#?&:]https?:\/\//i.test(text)

/**
 * The example in the pictures of our guide, before we changed them. Read once it
 * failed: a real link of that school can look like it.
 */
export const isGuideExample = (text: string) =>
  /^\s*https?:\/\/planif\.esiee\.f\w*\/.*project[il]d=6\b/i.test(text)

/** What to tell the student about `text`, once we know the reason. */
export const describeFailure = (
  reason: Reason,
  text: string,
): ImportFailure => {
  // Nothing of a code that opens an account is read or sent back.
  if (reason === Reason.LoginCode)
    return { reason, software: null, linkPage: null }
  const url = parseLink(text)
  const site = schoolSiteOf(text)
  const software =
    SOFTWARE_OF_PAGE[reason] ??
    site?.software ??
    (ADE_EXPORT.test(text) || ADE_SHORT_LINK.test(text) ? Software.Ade : null)
  const page = Object.values(PAGE_OF_SOFTWARE).includes(reason)
  return {
    reason,
    software,
    linkPage: site?.linkPage ?? (page && url ? reopen(url) : null),
  }
}

/**
 * What is wrong in the pasted text, seen before the school is asked, on any
 * site. Null when the link must be tried. The links that worked in production
 * gave null: keep it so, because a link refused here is never opened.
 */
export const findLinkMistake = (pasted: string): ImportFailure | null => {
  const text = pasted.trim()
  const reason = reasonOf(text)
  if (!reason) return null
  // No other link of this school would work: say so at once. A code that opens
  // an account comes first, because the apps then forget what was pasted.
  const isSchoolOnly =
    reason !== Reason.LoginCode && schoolSiteOf(text)?.schoolOnly
  return describeFailure(isSchoolOnly ? Reason.SchoolOnly : reason, text)
}
