import { ReplaceUrlRenamer } from "modules/fetch/renamers/replace-url-renamer"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const BREST_ADE_HOST = "ade.univ-brest.fr"

// Some Brest exports carry the project -1, which their server does not know.
const projectRenamer = new ReplaceUrlRenamer(
  /&projectId=-1(?=&|#|$)/,
  "&projectId=3", // 2025-2026
)

const uboStrategy = new SchoolStrategy({
  school: "ubo",
  match: [BREST_ADE_HOST],
  urlRenamers: [
    {
      // A student of Brest can also import the calendar of another server.
      rename: (url) =>
        url.includes(BREST_ADE_HOST) ? projectRenamer.rename(url) : url,
    },
  ],
})

export default uboStrategy
