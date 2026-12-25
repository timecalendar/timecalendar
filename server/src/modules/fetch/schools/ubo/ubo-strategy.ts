import { uboReader } from "modules/fetch/schools/ubo/ubo-reader"
import { hostOf, matchHost } from "modules/fetch/strategies/match-host"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const BREST_ADE = "ade.univ-brest.fr"

/** Changes the value of one parameter and leaves the rest as pasted. */
const replaceParameter = (
  url: string,
  { name, from, to }: { name: string; from: string; to: string },
) => {
  const [, start, query, hash] = /^([^?#]*\?)([^#]*)(.*)$/.exec(url) ?? []
  if (query === undefined) return url
  const parameters = query.split("&").map((parameter) => {
    // The "&" keeps a name that starts with "?", which the class would drop.
    const value = new URLSearchParams(`&${parameter}`).get(name)
    return value === from ? `${name}=${to}` : parameter
  })
  return `${start}${parameters.join("&")}${hash}`
}

const uboStrategy = new SchoolStrategy({
  school: "ubo",
  match: [matchHost(BREST_ADE), matchHost("m.univ-brest.fr")],
  urlRenamers: [
    {
      // Some Brest exports carry the project -1, which their server does not
      // know. A student of Brest can also import from another server, where the
      // project is left alone.
      rename: (url) =>
        hostOf(url) === BREST_ADE
          ? replaceParameter(url, { name: "projectId", from: "-1", to: "3" }) // 2025-2026
          : url,
    },
  ],
  reader: uboReader,
})

export default uboStrategy
