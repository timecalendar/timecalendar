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
    JSON.stringify({ message: `Cannot read\n${MOODLE}` }),
    `https://school.example/?${new URLSearchParams({ next: '{"jeton" : "SECRET"}' }).toString()}`,
    encodeURIComponent('{"jeton"\n\t: "SECRET"}'),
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
  const message = "J'ai scanné ceci : "

  it("leaves another text as it is", () => {
    const text = 'Mon "lien" {ADE} ne marche pas'
    expect(withoutLoginCodes(text)).toBe(text)
  })

  it.each([
    HYPERPLANNING,
    '{"login":"SECRET","jeton":"{SECRET}"}',
    MOODLE,
    "otpauth://totp/My School:student?secret=SECRET",
    `${MOODLE}\n${HYPERPLANNING}`,
  ])("keeps the words before the code %s", (code) => {
    expect(withoutLoginCodes(`${message}${code} SECRET`)).toBe(
      `${message}[login code, not kept]`,
    )
  })

  it.each([
    encodeURIComponent(MOODLE),
    `${encodeURIComponent(HYPERPLANNING)} "rien"`,
  ])("keeps nothing around the encoded code %s", (code) => {
    expect(withoutLoginCodes(`${message}${code}`)).toBe(
      "[login code, not kept]",
    )
  })
})
