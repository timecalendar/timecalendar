import { hyperplanningReader } from "modules/fetch/readers/hyperplanning"
import adeExportWindowRenamer from "modules/fetch/renamers/ade-export-window-renamer"
import webcalRenamer from "modules/fetch/renamers/webcal-renamer"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const genericStrategy = new SchoolStrategy({
  school: "generic",
  urlRenamers: [webcalRenamer, adeExportWindowRenamer],
  // Hyperplanning says who it is in each event, and new schools come every year
  // on addresses that we do not know. It leaves every other event as it is.
  reader: hyperplanningReader,
})

export default genericStrategy
