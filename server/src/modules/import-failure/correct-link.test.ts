import { correctLink } from "modules/import-failure/correct-link"

const PLANNINGS = "/jsp/custom/modules/plannings/"
const ADE = `https://ade.example.fr${PLANNINGS}anonymous_cal.jsp`
const TOKEN = "0123456789abcdef".repeat(4)

const correct = (pasted: string, siteExists = true) =>
  correctLink(pasted, { siteExists }).link

describe("correctLink", () => {
  it.each([
    [
      "marks",
      `<${ADE}?resources=1&amp;projectId=2>`,
      `${ADE}?resources=1&projectId=2`,
    ],
    [
      "google_page",
      '<iframe src="https://calendar.google.com/calendar/embed?height=600&amp;src=invented%40x.fr" width="800">',
      "https://calendar.google.com/calendar/ical/invented%40x.fr/public/basic.ics",
    ],
    [
      "scheme",
      `https://https://ade.example.fr/a.ics`,
      "https://ade.example.fr/a.ics",
    ],
    [
      "scheme",
      "https://webcal://ade.example.fr/a.ics",
      "webcal://ade.example.fr/a.ics",
    ],
    ["scheme", "htps://ade.example.fr/a.ics", "https://ade.example.fr/a.ics"],
    [
      "text",
      "TD1.2/TP3 : https://ade.example.fr/a.ics",
      "https://ade.example.fr/a.ics",
    ],
    [
      "scheme",
      "webcals://ade.example.fr/a.ics",
      "https://ade.example.fr/a.ics",
    ],
    ["text", `Voici ${ADE}?data=${TOKEN},1`, `${ADE}?data=${TOKEN},1`],
    ["text", `${ADE}?data=${TOKEN},1 | Emploi temps`, `${ADE}?data=${TOKEN},1`],
    [
      "text",
      "Bonjour,\nhttps://ade.example.fr/a.ics.\nMerci à vous !",
      "https://ade.example.fr/a.ics",
    ],
    [
      "text",
      "Mon lien : ade.example.fr/a.ics merci",
      "https://ade.example.fr/a.ics",
    ],
    [
      "spaces",
      "https.//ade. example.fr/invented/a.ics",
      "https://ade.example.fr/invented/a.ics",
    ],
    [
      "spaces",
      `${ADE}?resources=1&calType= ical&project Id=2`,
      `${ADE}?resources=1&calType=ical&projectId=2`,
    ],
    [
      "text",
      `${ADE}?data=${TOKEN},1${ADE}?data=${TOKEN},1`,
      `${ADE}?data=${TOKEN},1`,
    ],
    [
      "text",
      `Bonjour https://urldefense.com/v3/__${ADE}?resources=1__;!!invented`,
      `${ADE}?resources=1`,
    ],
    ["text", `(${ADE}?resources=1)[${ADE}?resources=1]`, `${ADE}?resources=1`],
    [
      "spaces",
      `${ADE}?data=${TOKEN.slice(0, 20)}\n${TOKEN.slice(20)},1`,
      `${ADE}?data=${TOKEN},1`,
    ],
    [
      "parameters",
      `${ADE}?resources=1&projectld=2&caIType=icaI`,
      `${ADE}?resources=1&projectId=2&calType=ical`,
    ],
    ["token_end", `${ADE}?data=${TOKEN}`, `${ADE}?data=${TOKEN},1`],
    ["token_end", `${ADE}?data=${TOKEN},`, `${ADE}?data=${TOKEN},1`],
    ["token_end", `${ADE}?data=${TOKEN}1`, `${ADE}?data=${TOKEN},1`],
    [
      "qr_picture",
      `https://ade.example.fr/QrCodeServlet?size=1&url=${encodeURIComponent(`${ADE}?data=${TOKEN},1`)}`,
      `${ADE}?data=${TOKEN},1`,
    ],
    [
      "google_page",
      "https://calendar.google.com/calendar/embed?src=invented%40group.calendar.google.com&ctz=Europe%2FParis",
      "https://calendar.google.com/calendar/ical/invented%40group.calendar.google.com/public/basic.ics",
    ],
    [
      "moved_host",
      `https://ade-web1-prod.uha.fr:8443${PLANNINGS}anonymous_cal.jsp?resources=1`,
      `https://www.emploisdutemps.uha.fr${PLANNINGS}anonymous_cal.jsp?resources=1`,
    ],
    [
      "school_page",
      "https://m.univ-brest.fr/7-1234",
      `https://ade.univ-brest.fr${PLANNINGS}anonymous_cal.jsp?resources=1234&projectId=7&calType=ical&nbWeeks=52`,
    ],
  ])("%s", (rule, pasted, link) => {
    expect(correctLink(pasted, { siteExists: true })).toMatchObject({
      link,
      rules: expect.arrayContaining([rule]) as string[],
    })
  })

  it("keeps the page of the school that a link was made from", () => {
    const page = "https://edt.univ-nantes.fr/invented/g12.html"
    expect(correctLink(`"${page}"`, { siteExists: true })).toEqual({
      link: "https://edt.univ-nantes.fr/invented/g12.ics",
      rules: ["marks", "school_page"],
      page,
    })
  })

  it("reads the group before the hash of a page", () => {
    expect(
      correct(
        "https://emploidutemps.univ-reunion.fr/direct/index.jsp?resources=1&projectId=2#tab&resources=3&projectId=4",
      ),
    ).toContain("?resources=1&projectId=2&")
  })

  it("repairs the name of a site only when it does not exist", () => {
    const pasted = `https://ade.univ-tour.fr${PLANNINGS}invented.shu`
    expect(correct(pasted)).toBe(pasted)
    expect(correct(pasted, false)).toBe(
      `https://ade.univ-tours.fr${PLANNINGS}invented.shu`,
    )
  })

  it.each([
    [
      "two groups, which a space may separate",
      `${ADE}?resources=12 34&projectId=1`,
    ],
    [
      "two different links",
      `${ADE}?data=${TOKEN},1 ${ADE}?data=${"f".repeat(64)},1`,
    ],
    ["a name of a site cut in two", "ade-1 2.example.fr/a.ics"],
    ["a list of groups", `${ADE}?resources=1, 12 34&projectId=1`],
    ["a group in the path", "https://edt.univ-nantes.fr/invented/g12 34.ics"],
    [
      "the page of a group and the link of another",
      "https://edt.univ-nantes.fr/invented/g12.html https://edt.univ-nantes.fr/invented/g13.ics",
    ],
    [
      "two groups that start the same way",
      "https://edt.univ-nantes.fr/invented/g12 https://edt.univ-nantes.fr/invented/g123",
    ],
    [
      "two calendars, one without a number",
      "https://example.fr/arts.ics https://edt.univ-nantes.fr/invented/g13.ics",
    ],
    ["two lists of groups", `${ADE}?resources=12 ${ADE}?resources=12,1`],
    [
      "a Google calendar and another link",
      "https://calendar.google.com/calendar/embed?src=invented%40x.fr https://edt.univ-nantes.fr/invented/g13.ics",
    ],
    [
      "a group written after a hash",
      "https://emploidutemps.univ-reunion.fr/direct/index.jsp?#ical.php?view=week&resources=12&projectId=2",
    ],
    [
      "two groups under one name written in two ways",
      "https://agendas.insa-rouen.fr/week.php?cal[]=2026-arts&cal%5B%5D=2026-science",
    ],
    ["two groups in codes", `${ADE}?resources=12 %33%34&projectId=1`],
    [
      "a link inside another one, next to a second",
      "https://example.fr/arts.ics https://urldefense.com/v3/__https://example.fr/science.ics__;!!invented",
    ],
    [
      "two links, one without https",
      "example.fr/arts.ics https://example.fr/science.ics",
    ],
    [
      "two Google calendars, one name in codes",
      "https://calendar.google.com/calendar/embed?src=arts%40example.org&%73rc=science%40example.org",
    ],
    [
      "two Google calendars on two lines",
      "https://calendar.google.com/calendar/embed?src=arts%40example.org\n&src=science%40example.org",
    ],
    [
      "a parameter that would repeat another",
      `${ADE}?resources=12&res0urces=34&projectId=1`,
    ],
    [
      "digits in a parameter that is no token",
      "https://example.fr/feed.ics?groupData=%33 %34",
    ],
    [
      "a letter in the code of a school",
      `https://ade.univ-tours.fr${PLANNINGS}abcI1234.shu`,
    ],
    ["a code cut by a space", `${ADE}?resources=12% 33&projectId=1`],
    [
      "a page that names two groups",
      "https://emploidutemps.univ-reunion.fr/direct/index.jsp?resources=1&projectId=2&resources=3",
    ],
    [
      "a link written after a hash",
      "https://ade.example.fr/feed.ics#https://calendar.google.com/calendar/embed?src=invented%40x.fr",
    ],
    ["a token with a missing letter", `${ADE}?data=${TOKEN.slice(1)}`],
    [
      "a page with several Google calendars",
      "https://calendar.google.com/calendar/embed?src=a%40x.fr&src=b%40x.fr",
    ],
    ["a file", "BEGIN:VCALENDAR\nURL:https://ade.example.fr/a.ics"],
    ["a link of a school that works", `${ADE}?data=${TOKEN},1`],
    [
      "the code that opens an account",
      '{"jeton":"INVENTED","url":"https://hp.example.fr"}',
    ],
  ])("leaves %s alone", (_, pasted) => {
    expect(correct(pasted, false)).toBe(pasted)
  })

  it.each([
    `${ADE}?resources=12, puis 34`,
    `${ADE}?resources=12, lO`,
    `${ADE}?resources=12\n,treize`,
    `${ADE}?projectId=3&code=1 GEA`,
    "https://example.fr/arts.ics science. ics",
  ])("never drops what can be the rest of the link: %s", (pasted) => {
    expect(correct(pasted).replace(/\s/g, "")).toBe(pasted.replace(/\s/g, ""))
  })

  it.each([
    "lien:ade.example.fr/g1.ics ou ade.example.fr/g2.ics",
    "lien:ade.example.fr/g1.ics ou https://ade.example.fr/g2.ics",
    'voici "ade.example.fr/g1.ics" ou ade.example.fr/g2.ics',
    "ade.example.fr:8443/g1.ics ou edt.example.fr/g2.ics",
    "https:/ade.example.fr/g1.ics ou ade.example.fr/g2.ics",
    "ade.example.fr/ g1.ics ou ade.example.fr/g2.ics",
    "ade.example.fr /g1.ics ou ade.example.fr/g2.ics",
    "ade.example. fr/g1.ics ou ade.example.fr/g2.ics",
    "lien:ade.example.fr?g=g1 ou ade.example.fr/g2.ics",
    "ade.example. fr/g1.ics ou https://ade.example.fr/g2.ics",
    "ade.example.fr /cal.jsp?resources=g1 ou https://ade.example.fr/g2.ics",
  ])("never chooses the second of two calendars: %s", (pasted) => {
    expect(correct(pasted)).toMatch(/g1.*g2/)
  })

  it("answers fast on a long hostile text", () => {
    const start = Date.now()
    for (const text of [
      "https://a.fr/?".padEnd(4_000, "&code=a"),
      `${ADE}?data=`.padEnd(4_000, "a1"),
      "https://".repeat(500),
      "htp:// ".repeat(570),
      "a.".repeat(2_000),
      `${"#".repeat(2_660)} ${"a.fr/(".repeat(223)}`,
      `https://a.fr/a.ics${" ".repeat(3_900)}1`,
      `a${"\n".repeat(3_900)}b`,
      `https://a.fr/direct${" \t".repeat(1_900)}x`,
      `${"https://a.fr/a.ics ".padEnd(3_999, "ab ")}/`,
      `${"a ".repeat(1_900)}ab.fr/a.ics`,
    ])
      correct(text, false)
    expect(Date.now() - start).toBeLessThan(1_000)
  })
})
