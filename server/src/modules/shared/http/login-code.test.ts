import { isLoginCode, withoutLoginCodes } from "modules/shared/http/login-code"

const HYPERPLANNING =
  '{"jeton":"SECRET","login":"SECRET","url":"https://school.example/hp"}'
const MOODLE = "moodlemobile://https://moodle.example?qrlogin=SECRET&userid=1"

describe("isLoginCode", () => {
  it.each([
    HYPERPLANNING,
    '{ "avecPageConnexion" : false, "Jeton" : "SECRET" }',
    // Only a part of it.
    '{"jeton":"SEC',
    '"jeton": "SECRET"}',
    MOODLE,
    "otpauth://totp/School:student?secret=SECRET",
    "otpauth-migration://offline?data=SECRET",
    "FIDO:/123",
    " fido:/123",
    `https://school.example/?next=${MOODLE}`,
    encodeURIComponent(HYPERPLANNING),
    encodeURIComponent('{"jeton" : "SECRET"}'),
    `https://school.example/?next=${encodeURIComponent(MOODLE)}`,
    encodeURIComponent(encodeURIComponent(MOODLE)),
    JSON.stringify({ message: `Cannot read ${HYPERPLANNING}` }),
  ])("recognises %s", (text) => {
    expect(isLoginCode(text)).toBe(true)
  })

  it.each([
    "https://moodle.example/calendar/export_execute.php?userid=1&authtoken=ABC",
    "https://school.example/ical/jeton/calendar.ics?jeton=ABC",
    "https://school.example/calendar.ics?group=otpauth:1,fido:1,moodlemobile:2",
    "https://school.example/calendar.ics?ticket=ST-1-ABC&name=100%",
    "",
  ])("lets %s through", (text) => {
    expect(isLoginCode(text)).toBe(false)
  })
})

describe("withoutLoginCodes", () => {
  it.each([
    ["Bonjour, rien ne marche", "Bonjour, rien ne marche"],
    [
      `J'ai scanné ${HYPERPLANNING} et rien`,
      "J'ai scanné [login code, not kept] et rien",
    ],
    [
      `Voici\n${MOODLE}\n${MOODLE}`,
      "Voici\n[login code, not kept]\n[login code, not kept]",
    ],
    [`Voici ${encodeURIComponent(MOODLE)}`, "[login code, not kept]"],
  ])("keeps the words around the code", (text, clean) => {
    expect(withoutLoginCodes(text)).toBe(clean)
  })
})
