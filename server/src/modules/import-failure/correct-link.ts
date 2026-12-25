import { KNOWN_ADE_HOSTS } from "modules/import-failure/known-ade-hosts"
import { LINK_MAX_LENGTH } from "modules/import-failure/link-mistake"
import { isLoginCode } from "modules/shared/http/login-code"

type Rule = (link: string) => string

/** What a link starts with. */
const START = /(?:https?|webcals?):\/\//gi
const PLANNINGS = "/jsp/custom/modules/plannings/"
export const ADE_EXPORT =
  /\/(?:jsp\/custom\/modules\/plannings|ics\d?)\/(?:anonymous_cal|direct_cal)\.jsp/i

/** Quotes and brackets around the link, and the "&" of a web page. */
const trimMarks: Rule = (link) => {
  const trimmed = link
    .trim()
    .replace(/^[\u200b\ufeff"'<>«»“”`]+|[\u200b\ufeff"'<>«»“”`]+$/g, "")
  return ADE_EXPORT.test(trimmed) ? trimmed.replace(/&amp;/g, "&") : trimmed
}

/** The address of the picture of an ADE QR code holds the link. */
const readQrPicture: Rule = (link) => {
  const inside =
    /^https?:\/\/[^?#]*\/QrCodeServlet\?[^#]*?url=(https?[^#]*)/i.exec(
      link,
    )?.[1]
  if (!inside) return link
  return /^https?%3a/i.test(inside) ? safeDecode(inside) : inside
}

const safeDecode = (text: string) => {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/** The id of a public Google calendar, written as it is or in base 64. */
const googleId = (value: string) => {
  const id = safeDecode(value)
  if (id.includes("@")) return id
  const decoded = Buffer.from(id, "base64url").toString("utf8")
  return /^[^\s@/]+@[\w.-]+$/.test(decoded) ? decoded : undefined
}

const readGooglePage: Rule = (link) => {
  const [, path, query] =
    /^https?:\/\/(?:www\.google\.com\/calendar|calendar\.google\.com\/calendar)\/(?!ical\/)([^\s?#"']*)\?([^\s#"']*)(?:["'#]|$)/i.exec(
      link,
    ) ?? []
  if (!query || /(?:^|\/)(?:render|event)\b/.test(path)) return link
  const ids = new Set(
    query
      .replace(/&amp;/g, "&")
      .split("&")
      .map((parameter) => parameter.split("="))
      .filter(([name]) => /^(?:src|cid)$/i.test(safeDecode(name)))
      .map(([, id]) => googleId(id ?? "")),
  )
  const [id] = ids
  return ids.size === 1 && id
    ? `https://calendar.google.com/calendar/ical/${encodeURIComponent(id)}/public/basic.ics`
    : link
}

/** A link cut before the end of its token: it opens nothing by itself. */
const isCutLink = (link: string) => {
  const token = /_cal\.jsp(?:\?(?:data=([\da-f]*))?)?$/i.exec(link)
  return token !== null && (token[1] ?? "").length % 32 !== 0
}

/** The home page of a site names no group. */
const isHomePage = (link: string) => /^\w+:\/\/[^/?#]*\/?$/.test(link)

/** An address without "https://", not the rest of one that a line break cut. */
const BARE_START =
  /(?<=[\s([<])(?<!:\/\/[^/]*\s+)(?=(?:[\w-]+\.)+[a-z]{2,}\/\S)|^(?=(?:[\w-]+\.)+[a-z]{2,}\/\S)/gi

/** Each link of a text, without what a message writes after it: "[link](link)". */
const linksOf = (text: string) => {
  const starts = [...text.matchAll(START), ...text.matchAll(BARE_START)]
    .map(({ index }) => index)
    .sort((a, b) => a - b)
    // An address in a parameter (url=https://...) or after a "#" is not one more.
    .filter(
      (at) =>
        at === 0 ||
        !/[?&][\w-]+=$|(?:^|\s)[^\s#]*#\S*$/.test(text.slice(0, at)),
    )
  return starts
    .map((at, i) => text.slice(at, starts[i + 1]).replace(/[\s.,;()[\]]+$/, ""))
    .filter((link) => link.length > 12)
}

/**
 * Words after a file or a token that is whole: "https://... merci". Never after a
 * group, since the words can be the rest of its name. A digit, a sign or a second
 * file in what follows can be the rest of a link cut by a space.
 */
const WORDS_AFTER =
  /(\S\.ics|_cal\.jsp\?data=(?:[\da-f]{32}){2,},1)[.,;!)]*\s(?=[^]*\p{L}{2})(?![^]*(?:[\p{N}=&/?%_]|\.\p{L}|\.\s*ics))[^]*$/iu

/**
 * What comes before an address without "https://" is a sentence. A dot, a slash,
 * a dash or a digit in the last word can be the start of the same address:
 * "ade. univ.fr". A dot inside a word is another address, maybe damaged.
 */
const SENTENCE_BEFORE =
  /^(?![^]*(?:\/\/|\.\w))(?:[^]*\s)?[^\s./]*[^\s./\d-][\s([<]+$/

/** An address that `linksOf` does not see: glued to a word, damaged, with a port. */
const HIDDEN_ADDRESS = /\.[a-z]{2,}(?::\d+)?\/\S|\.ics\b|[?&][\w-]+=/i

/** Keeps the link in a text, or one of two copies. Two links are left alone. */
const takeOutOfText: Rule = (pasted) => {
  if (/^begin:vcal/i.test(pasted)) return pasted
  // The mail of some schools writes each link inside one of its own.
  const text = pasted
    .replace(
      /https?:\/\/urldefense\.com\/v\d\/__(https?:\/\/.+?)__;\S*/gi,
      "$1",
    )
    .replace(WORDS_AFTER, "$1")
  const all = linksOf(text)
  if (!all.length) return text
  const before = text.slice(0, text.indexOf(all[0]))
  if (HIDDEN_ADDRESS.test(before)) return pasted
  const links = all.filter((link) => !isHomePage(link))
  const kept = links.length ? links : all
  const clean = kept.map((link) => link.replace(/\s/g, ""))
  const full = clean.reduce((a, b) => (b.length > a.length ? b : a))
  const isCopy = (link: string) =>
    link === full ||
    (/_cal\.jsp\?data=[\da-f]+$/i.test(link) && `${link},1` === full) ||
    (isCutLink(link) && full.startsWith(link))
  if (!clean.every(isCopy)) return pasted
  const at = text.search(START)
  const isInText = at < 0 ? SENTENCE_BEFORE.test(before) : at > 0
  return all.length > 1 || isInText ? kept[clean.indexOf(full)] : text
}

/** "https" missing, written twice or misspelled. */
const repairScheme: Rule = (link) => {
  const fixed = link
    .replace(
      /^(?:https?|webcals?)[:;]?\/{0,3}\s*(?=(?:https?|webcals?):\/\/)/i,
      "",
    )
    .replace(/^webcals:\/\//i, "https://")
    .replace(
      /^h{1,2}t{1,3}p{1,2}s?\s*[:;.]?\s*\/{1,3}\s*(?=[\w-]+\.)/i,
      (scheme) => (/s/i.test(scheme) ? "https://" : "http://"),
    )
  if (/^[a-z][a-z0-9+.-]*:/i.test(fixed)) return fixed
  return /^\/{0,2}(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?:]|$)/i.test(fixed)
    ? `https://${fixed.replace(/^\/+/, "")}`
    : fixed
}

/** Two digits with a space between them, also when they are written "%33 %34". */
const SPLIT_DIGITS = /(?:\d|%3\d)\s+(?:\d|%3\d)|%[\da-f]?\s/i

/**
 * The spaces and new lines that a phone adds when it copies the text of a
 * picture. Never between two digits, except in a token: they could be two groups,
 * and joining them could open the timetable of somebody else.
 */
const removeSpaces: Rule = (link) => {
  if (!/\s/.test(link) || !/^(?:https?|webcal):\/\//i.test(link)) return link
  if (
    [...link.matchAll(START)].length > 1 ||
    SPLIT_DIGITS.test(link.replace(/[?&]\s*(?:data|encryptedUrl)=[^&]*/i, ""))
  )
    return link
  const joined = link
    .replace(
      /(anonymous|direct)[\s_.-]*cal\s*[.,]?\s*jsp/i,
      (_, name: string) => `${name.toLowerCase()}_cal.jsp`,
    )
    .replace(/\s+/g, "")
  return ADE_EXPORT.test(joined) ||
    /\.ics|\/portal\/\?encryptedUrl/i.test(joined)
    ? joined
    : link
}

/** The same parameter twice can name two groups. */
const repeatsParameter = (link: string) => {
  const names = [...link.matchAll(/[?&]([^=&]+)=/g)].map(([, name]) =>
    safeDecode(name).replace(/\[.*$/, "").toLowerCase(),
  )
  return new Set(names).size < names.length
}

const PARAMETERS = [
  "projectId",
  "displayConfigId",
  "calType",
  "firstDate",
  "lastDate",
  "nbWeeks",
  "resources",
  "data",
  "encryptedUrl",
]

/** Letters that a camera mistakes for each other become the same one. */
const lookalike = (text: string) =>
  text
    .toLowerCase()
    .replace(/[il1|!]/g, "i")
    .replace(/0/g, "o")

const PARAMETER_BY_LOOK = new Map(
  PARAMETERS.map((name) => [lookalike(name), name]),
)
const CALENDAR_TYPES: Record<string, string> = { icai: "ical", vcai: "vcal" }

/** `projectld` for `projectId`, `ca1Type` for `calType`. Values stay as pasted. */
const repairParameters: Rule = (link) => {
  const at = link.indexOf("?")
  if (at < 0 || !ADE_EXPORT.test(link) || repeatsParameter(link)) return link
  const parameters = link
    .slice(at + 1)
    .split("&")
    .map((parameter) => {
      const equals = parameter.indexOf("=")
      if (equals < 1) return parameter
      const pasted = parameter.slice(0, equals)
      const value = parameter.slice(equals + 1)
      const name = PARAMETERS.includes(pasted)
        ? pasted
        : (PARAMETER_BY_LOOK.get(lookalike(pasted.replace(/\W/g, ""))) ??
          pasted)
      const isWrongType =
        name === "calType" && value && !["ical", "vcal"].includes(value)
      return `${name}=${(isWrongType && CALENDAR_TYPES[lookalike(value)]) || value}`
    })
  const repaired = `${link.slice(0, at)}?${parameters.join("&")}`
  return repeatsParameter(repaired) ? link : repaired
}

/** Puts back the ",1" that ends the token of ADE, when the token is whole. */
const repairTokenEnd: Rule = (link) => {
  const [, before, token, after] =
    /^(.*(?:anonymous_cal|direct_cal)\.jsp\?data=)([^&#]*)(.*)$/.exec(link) ??
    []
  if (!token) return link
  const [, hex, end] = /^([0-9a-f]+)(.*)$/i.exec(safeDecode(token)) ?? []
  if (!hex) return link
  if (hex.length % 32 === 0 && hex.length >= 64) {
    const isDamaged =
      end !== ",1" && /^(?:|,|,1\W{0,3}|,[Il|]\W?|[.;]1|1?\W{1,2})$/.test(end)
    return isDamaged ? `${before}${hex},1${after}` : link
  }
  return hex.length % 32 === 1 && hex.length > 64 && hex.endsWith("1") && !end
    ? `${before}${hex.slice(0, -1)},1${after}`
    : link
}

/** Names that only work inside the school, or that it no longer uses. */
const MOVED_HOSTS: Record<string, string> = {
  "ade-web1-prod.uha.fr": "www.emploisdutemps.uha.fr",
  "ade-web2-prod.uha.fr": "www.emploisdutemps.uha.fr",
  "ade-rmi-prod.uha.fr": "www.emploisdutemps.uha.fr",
}

const followMovedHost: Rule = (link) => {
  const [, host, path] =
    /^(?:https?|webcal):\/\/([^/:?#]+)(?::\d+)?(\/\w+\/custom\/modules\/plannings\/.*)$/i.exec(
      link,
    ) ?? []
  const today = MOVED_HOSTS[host?.toLowerCase()]
  return today ? `https://${today}${path}` : link
}

/**
 * Pages of schools whose address holds what the calendar link needs. Each rule
 * keeps the group or the token that the student pasted.
 */
const SCHOOL_PAGES: readonly [RegExp, string][] = [
  // La Réunion
  [
    /^https?:\/\/(emploidutemps\.univ-reunion\.fr)\/direct\/(?:index|myplanning)\.jsp\?(?=(?:.*&)?resources=(\d+(?:,\d+)*)(?:&|$))(?=(?:.*&)?projectId=(\d+)(?:&|$)).*$/i,
    `https://$1${PLANNINGS}anonymous_cal.jsp?resources=$2&projectId=$3&calType=ical&nbWeeks=26`,
  ],
  // Bordeaux Montaigne
  [
    /^https?:\/\/(edt\.iut\.u-bordeaux-montaigne\.fr)\/portal\/[^?]*\?(?=(?:.*&)?resourcesIds=(\d+(?:,\d+)*)(?:&|$))(?=(?:.*&)?projectId=(\d+)(?:&|$)).*$/i,
    `https://$1${PLANNINGS}anonymous_cal.jsp?resources=$2&projectId=$3&calType=ical&nbWeeks=26`,
  ],
  // Côte d'Azur
  [
    /^https?:\/\/(edtweb\.univ-cotedazur\.fr)\/direct\/index\.jsp\?(?=(?:.*&)?code=([a-z][^&]*)(?:&|$))(?=(?:.*&)?projectId=(\d+)(?:&|$)).*$/i,
    `https://$1${PLANNINGS}anonymous_cal.jsp?code=$2&projectId=$3&calType=ical&nbWeeks=40`,
  ],
  // Brest, page for phones
  [
    /^https?:\/\/m\.univ-brest\.fr\/(\d+)-(\d+)$/i,
    `https://ade.univ-brest.fr${PLANNINGS}anonymous_cal.jsp?resources=$2&projectId=$1&calType=ical&nbWeeks=52`,
  ],
  // Nantes
  [
    /^(?:https?:\/\/)?(edt\.univ-nantes\.fr\/[\w-]+\/g\d+)(?:\.(?:html?|htlm|xml|pdf|[il]cal))?$/i,
    "https://$1.ics",
  ],
  // Angers
  [
    /^(?:https?|webcal):\/\/edt\.univ-angers\.fr\/edt\/ressource\?(?:.*&)?id=G?([0-9A-F]{32})(?:&.*)?$/,
    "https://edt.univ-angers.fr/edt/ics?id=G$1",
  ],
  // INSA Rouen
  [
    /^https?:\/\/agendas\.insa-rouen\.fr(?::443)?\/(?:\d{4}\/)?(?:day|week|month|year|print)\.php\?(?:.*&)?cal(?:\[\]|%5B%5D)?=(20\d\d)-([a-z0-9-]+)(?=[&#]|$).*$/i,
    "https://agendas.insa-rouen.fr/$1/calendars/$1-$2.ics",
  ],
  // Paris Cité, law then mathematics
  [
    /^(https?:\/\/(?:www2\.droit\.univ-paris5\.fr|www2\.droit\.parisdescartes\.fr)\/.*)#ical\.php\?/i,
    "$1ical.php?",
  ],
  [
    /^https:\/\/www2\.droit\.univ-paris5\.fr\//i,
    "https://www2.droit.parisdescartes.fr/",
  ],
  [
    /^https?:\/\/edt\.math\.univ-paris-diderot\.fr\/#\/parcours\/[^/]+\/[^/]+\/(\d+)$/i,
    "https://edt.math.univ-paris-diderot.fr/data/$1.ics",
  ],
  // IAE Réunion
  [
    /^(\/ajax\/agenda-iae-export\.php\?u=\d+)(?:&.*|#.*)?$/i,
    "https://www.iae-reunion.fr$1",
  ],
  // Bordeaux INP
  [
    /^(https?:\/\/ade(?:app)?\.bordeaux-inp\.fr)\/custom\/modules\//i,
    "$1/jsp/custom/modules/",
  ],
  // INSA Strasbourg
  [
    /^(https?:\/\/apps-int\.insa-strasbourg\.fr\/ade\/export\.php\?data=(?:[0-9a-f]{32}){2,})$/i,
    "$1,1",
  ],
  // Hyperplanning, one or three characters lost at the end
  [/^(.*\/Telechargements\/ical\/.*[?&]param=[0-9a-f]{34}3)$/i, "$11"],
  [/^(.*\/Telechargements\/ical\/.*[?&]param=[0-9a-f]{32}3)$/i, "$1d31"],
  // The page of a shared Outlook calendar
  [
    /^https?:\/\/outlook\.(office365|office|live)\.com\/(?:owa\/)?calendar\/(?:published\/)?([^?#]+)\/calendar\.html.*$/i,
    "https://outlook.$1.com/owa/calendar/$2/calendar.ics",
  ],
  // Signs or words glued to the end
  [/^(https?:\/\/[^?#\s]+\.ics)[*)\]>,;.]+$/i, "$1"],
  [/^(https?:\/\/[^?#\s]+\/ical\/[a-z0-9-]+\/schedule\.ics)[a-z].*$/i, "$1"],
]

const readSchoolPage: Rule = (link) => {
  // Only two sites write the group after a "#".
  const inFragment =
    /^https?:\/\/(?:www2\.droit\.(?:univ-paris5|parisdescartes)|edt\.math\.univ-paris-diderot)\.fr\//i.test(
      link,
    )
  const address = inFragment ? link : link.replace(/#[^]*$/, "")
  if (repeatsParameter(address)) return link
  const calendar = SCHOOL_PAGES.reduce(
    (current, [page, replacement]) => current.replace(page, replacement),
    address,
  )
  return calendar === address ? link : calendar
}

/** How many letters to change, add or remove to go from one name to another. */
const distance = (a: string, b: string) => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next.push(
        Math.min(
          next[j - 1] + 1,
          row[j] + 1,
          row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
        ),
      )
    row = next
  }
  return row[b.length]
}

const digits = (text: string) => text.replace(/\D/g, "")
const domainOf = (host: string) => host.split(".").slice(-2)[0]

/**
 * One or two wrong letters in the name of a known ADE site. Only for a name
 * that does not exist. Two schools can differ by a digit (lyon1, lyon2) or have
 * very short names, and those are never swapped.
 */
const repairHost: Rule = (link) => {
  const [, scheme, pasted, path] =
    /^(https?|webcal):\/\/([^/?#]+)(\/.*)$/i.exec(link) ?? []
  if (!pasted || !/\/(?:jsp\/custom|direct|portal|ics\d)\//i.test(path))
    return link
  const host = pasted.toLowerCase()
  if (!host.includes(".") || KNOWN_ADE_HOSTS.includes(host)) return link

  const near = KNOWN_ADE_HOSTS.filter(
    (known) => Math.abs(known.length - host.length) <= 2,
  )
    .map((known) => ({ known, letters: distance(host, known) }))
    .sort((a, b) => a.letters - b.letters)
  const [best, second] = near
  if (!best || best.letters > (host.length < 18 ? 1 : 2)) return link
  if (second?.letters === best.letters) return link

  const [from, to] = [domainOf(host), domainOf(best.known)]
  if (digits(host) !== digits(best.known)) return link
  if (from.length >= 6 && distance(from, to) > 1) return link
  if (to.length < 6 && from !== to) return link
  return `${scheme}://${best.known}${path}`
}

const RULES: Readonly<Record<string, Rule>> = {
  marks: trimMarks,
  text: takeOutOfText,
  qr_picture: readQrPicture,
  google_page: readGooglePage,
  scheme: repairScheme,
  spaces: removeSpaces,
  host: repairHost,
  parameters: repairParameters,
  token_end: repairTokenEnd,
  moved_host: followMovedHost,
  school_page: readSchoolPage,
}

/**
 * The link the student meant, and the rules that found it. Use it only after
 * the pasted text failed: a link that works must stay as it is. The result is a
 * guess until the school answers with classes. `page` is the page of the school
 * that the link was made from, if any.
 *
 * No rule guesses a letter of a token, since another token can be the timetable
 * of somebody else.
 */
export const correctLink = (
  pasted: string,
  { siteExists }: { siteExists: boolean },
): { link: string; rules: string[]; page: string | null } => {
  if (pasted.length > LINK_MAX_LENGTH || isLoginCode(pasted))
    return { link: pasted, rules: [], page: null }
  const rules: string[] = []
  // Thousands of spaces in a row would keep the patterns busy for seconds.
  const text = pasted.replace(/\s{2,}/g, (run) =>
    run.includes("\n") ? "\n" : " ",
  )
  let link = text
  let page: string | null = null
  for (const [name, rule] of Object.entries(RULES)) {
    if (name === "host" && siteExists) continue
    const corrected = rule(link)
    if (corrected !== link) {
      rules.push(name)
      if (name === "school_page") page = link
    }
    link = corrected
    // Which of the two would be a guess.
    if (name === "text" && linksOf(link).length > 1)
      return { link: pasted, rules: [], page: null }
  }
  return { link: link === text ? pasted : link, rules, page }
}
