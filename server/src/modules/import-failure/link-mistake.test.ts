import {
  ImportFailureReason,
  TimetableSoftware,
} from "modules/import-failure/import-failure.model"
import {
  findLinkMistake,
  LINK_MAX_LENGTH,
} from "modules/import-failure/link-mistake"

const TOKEN = "0123456789abcdef".repeat(4)
const PLANNINGS = "https://ade.example.fr/jsp/custom/modules/plannings"

describe("findLinkMistake", () => {
  it.each<[string, string]>([
    ["ade_page_new", "https://ade.example.fr/portal/?encryptedUrl=abc"],
    ["ade_page_new", "https://ade.example.fr/portal"],
    ["ade_page_new", "https://edt.univ-lyon1.fr/"],
    ["ade_page_new", "https://edt.univ-lyon1.fr/direct/index.jsp"],
    ["ade_page_old", "https://ade.example.fr/direct/myplanning.jsp"],
    ["ade_page_old", "https://ade.example.fr/direct/index.jsp?projectId=1"],
    ["ade_page_old", "https://ade.example.fr/jsp/standard/gui/interface.jsp"],
    [
      "celcat_page",
      "https://celcat.example.fr/calendar/cal?vt=month&dt=2030-01-01&et=group&fid0=abc",
    ],
    ["celcat_page", "https://edt.univ-tlse3.fr/calendar/default.aspx"],
    ["celcat_page", "https://ical.vinci.be/"],
    ["celcat_page", "https://calendarfeed.oniris-nantes.fr/"],
    ["hyperplanning_page", "https://hp.example.fr/hp/etudiant"],
    ["ypareo_page", "https://ypareo.example.fr/index.php/apprenant/planning"],
    ["login_page", "https://cas.example.fr/cas/login?service=x"],
    ["login_code", '{"jeton":"ABC","login":"DEF"}'],
    ["empty", "   "],
    ["not_a_link", "L3 informatique"],
    ["not_a_link", "BEGIN:VCALENDAR"],
    ["not_a_link", "https://localhost/a.ics"],
    ["not_a_link", `https://ade.example.fr/${"a".repeat(LINK_MAX_LENGTH)}`],
    [
      "two_links",
      "https://ade.example.fr/portal/ https://b.example.fr/private/key",
    ],
    ["two_links", "https://a.example.fr/1.ics https://b.example.fr/2.ics"],
    ["ade_link_too_early", `${PLANNINGS}/.shu`],
    ["cut_link", `${PLANNINGS}/anonymous_cal.jsp?data=${TOKEN.slice(3)}`],
    ["cut_link", `${PLANNINGS}/anonymous_cal.jsp?data=`],
    ["cut_link", `${PLANNINGS}/anonymous_cal.jsp`],
    [
      "nothing_selected",
      `${PLANNINGS}/anonymous_cal.jsp?resources=&projectId=1&calType=ical`,
    ],
    ["nothing_selected", `${PLANNINGS}/anonymous_cal.jsp?data=null`],
    ["document", "https://files.example.fr/planning.pdf"],
    ["document", "https://docs.google.com/spreadsheets/d/abc"],
    ["school_only", "https://celcat.univ-tlse2.fr/cal?vt=month"],
  ])("finds %s in %s", (reason, text) => {
    expect(findLinkMistake(text)?.reason).toBe(reason)
  })

  it.each([
    `${PLANNINGS}/anonymous_cal.jsp?data=${TOKEN},1`,
    `${PLANNINGS}/anonymous_cal.jsp?resources=12,13&projectId=3&calType=ical&nbWeeks=4`,
    `${PLANNINGS}/direct_cal.jsp?data=${TOKEN}`,
    `${PLANNINGS}/aBcDeFgH.shu`,
    "webcal://edt.example.fr/icalfeed/ical/abc/schedule.ics",
    "https://edt.univ-lyon1.fr/jsp/custom/modules/plannings/aBcDeFgH.shu",
    "https://hp.example.fr/hp/Telechargements/ical/Edt.ics?version=2030&param=643d5b31",
    "https://calendar.google.com/calendar/ical/abc%40group.calendar.google.com/public/basic.ics",
    "https://mail.example.fr/?url=https://edt.example.fr/a.ics",
    "https://calendar.google.com/calendar/ical/abc/public/basic.ics?metadata=null",
    "https://calendar.google.com/calendar/ical/abc/public/basic.ics#https://docs.google.com/document/d/abc",
    "https://calendar.google.com/calendar/ical/abc/public/basic.ics#source:https://example.fr",
    `${PLANNINGS}/anonymous_cal.jsp?resources=1&projectId=6&calType=ical#&resources=`,
    "https://drive.google.com/uc?export=download&id=abc",
    // The example of our guide is only known once it failed.
    "https://planif.esiee.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?resources=1&projectId=6",
    "https://planning.unilim.fr/jsp/custom/modules/plannings/aBcDeFgH.shu",
  ])("lets the link %s be tried", (link) => {
    expect(findLinkMistake(link)).toBeNull()
  })

  it("gives the page back, so that the student can open it again", () => {
    expect(
      findLinkMistake("https://ade.example.fr/portal/?encryptedUrl=abc"),
    ).toEqual({
      reason: ImportFailureReason.AdePageNew,
      software: TimetableSoftware.AdeNew,
      linkPage: "https://ade.example.fr/portal/?encryptedUrl=abc",
    })
  })

  it.each([
    [
      "what signs out",
      "https://ade.example.fr/direct/myplanning.jsp?logout=true&Ticket=abc&resources=1,2",
      "https://ade.example.fr/direct/myplanning.jsp?resources=1%2C2",
    ],
    [
      "a session",
      "https://ade.example.fr/jsp/standard/gui/interface.jsp;jsessionid=abc",
      "https://ade.example.fr/jsp/standard/gui/interface.jsp",
    ],
    [
      "a password",
      "https://name:invented@ade.example.fr/portal/#access_token=abc",
      "https://ade.example.fr/portal/",
    ],
    [
      "a site read in the path",
      "https://ade.example.fr//Fall term/jsp/standard/gui/interface.jsp",
      "https://ade.example.fr//Fall%20term/jsp/standard/gui/interface.jsp",
    ],
    [
      "another text",
      "https://ade.example.fr/portal/?encryptedUrl=abc and my name",
      "https://ade.example.fr/portal/",
    ],
  ])("keeps %s out of the page to open", (_, text, page) => {
    expect(findLinkMistake(text)?.linkPage).toBe(page)
  })

  it("opens the page that sends the link, when we know it", () => {
    expect(
      findLinkMistake("https://edt.univ-tlse3.fr/calendar/cal?vt=month"),
    ).toEqual({
      reason: ImportFailureReason.CelcatPage,
      software: TimetableSoftware.Celcat,
      linkPage: "https://edt.univ-tlse3.fr/icalfeed/",
    })
  })

  it.each([
    ["ade.example.fr", TimetableSoftware.Ade],
    ["edt.univ-lyon1.fr", TimetableSoftware.AdeNew],
  ])("tells the version of ADE from the site only: %s", (host, software) => {
    expect(
      findLinkMistake(`https://${host}/jsp/custom/modules/plannings/.shu`),
    ).toMatchObject({ software })
  })

  it.each([
    "https://moodle.example.fr/moodlemobile://token=abc",
    // No link of this school works, but the apps must forget this one.
    "https://planning.unilim.fr/moodlemobile://token=abc",
  ])("sends nothing back from a code that opens an account: %s", (code) => {
    expect(findLinkMistake(code)).toEqual({
      reason: ImportFailureReason.LoginCode,
      software: null,
      linkPage: null,
    })
  })

  it("answers fast for a hostile text", () => {
    const text =
      `https://a.fr/_cal.jsp?${"&resources=http://".repeat(230)}`.slice(
        0,
        LINK_MAX_LENGTH,
      )
    expect(text).toHaveLength(LINK_MAX_LENGTH)
    const startedAt = performance.now()
    findLinkMistake(text)
    expect(performance.now() - startedAt).toBeLessThan(200)
  })
})
