import { classifyCalendarSource } from "modules/fetch/calendar-source-classifier"

describe("classifyCalendarSource", () => {
  it.each(["", " ", "/calendar", "not a URL", "https://", "https://%"])(
    "rejects malformed source %j",
    (source) => {
      expect(classifyCalendarSource(source)).toEqual({
        accepted: false,
        reason: "malformed",
      })
    },
  )

  it.each([
    "ftp://example.com/a.ics",
    "file:///tmp/a.ics",
    "data:text/plain,a",
    "javascript:alert(1)",
  ])("rejects unsupported scheme %j", (source) => {
    expect(classifyCalendarSource(source)).toEqual({
      accepted: false,
      reason: "unsupported-scheme",
    })
  })

  it.each([
    '{"jeton":"ABC","login":"DEF","url":"https://school.example/hp/mobile"}',
    '{ "avecPageConnexion" : false, "Jeton" : "ABC" }',
    "%7B%22jeton%22%3A%22ABC%22%7D",
    "moodlemobile://https://moodle.example?qrlogin=ABC&userid=1",
    "https://school.example/?next=moodlemobile://https://moodle.example",
    "otpauth://totp/School:student?secret=ABC",
    "otpauth-migration://offline?data=ABC",
    "FIDO:/123",
    " fido:/123",
  ])("rejects the code that opens an account %s", (source) => {
    expect(classifyCalendarSource(source)).toEqual({
      accepted: false,
      reason: "login-code",
    })
  })

  const uiUrls = [
    "https://edt.univ-lyon1.fr/",
    "https://edt.univ-lyon1.fr/jsp/standard/index.jsp",
    "https://plannings.ube.fr/",
    "https://plannings.ube.fr/jsp/standard/index.jsp",
    "https://proseconsult.umontpellier.fr/",
    "https://proseconsult.umontpellier.fr/direct",
    "https://proseconsult.umontpellier.fr/direct/",
    "https://planning.univ-rennes.fr/",
    "https://planning.univ-rennes.fr/jsp/standard/index.jsp",
    "https://planning.univ-rennes.fr/direct",
    "https://planning.univ-rennes.fr/direct/",
    "https://edt.univ-tlse3.fr/calendar",
    "https://edt.univ-tlse3.fr/calendar/",
    "https://edt.univ-tlse3.fr/calendar/default.aspx",
  ]

  it.each(uiUrls)("rejects exact timetable UI %s", (source) => {
    expect(classifyCalendarSource(`${source}?data=opaque#fragment`)).toEqual({
      accepted: false,
      reason: "timetable-ui",
    })
  })

  it.each([
    "http://example.com/calendar",
    "https://example.com/direct/",
    "https://example.com/",
    "https://edt.univ-lyon1.fr.evil.test/",
    "https://sub.edt.univ-lyon1.fr/",
    "https://univ-lyon1.fr/",
    "https://edt.univ-lyon1.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?calType=ical",
    "https://plannings.ube.fr/jsp/custom/modules/plannings/direct_cal.jsp?calType=ical",
    "https://planning.univ-rennes.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?calType=ical",
    "https://edt.univ-tlse3.fr/calendar/export.ics",
    "webcal://example.com/calendar.ics",
    // Links of calendars, whatever the words they hold.
    "https://moodle.example/calendar/export_execute.php?userid=1&authtoken=ABC",
    "https://school.example/ical/jeton/calendar.ics",
    "https://school.example/calendar.ics?group=fido:1",
  ])("accepts non-UI source %s", (source) => {
    expect(classifyCalendarSource(source)).toEqual({
      accepted: true,
      url: new URL(source),
    })
  })
})
