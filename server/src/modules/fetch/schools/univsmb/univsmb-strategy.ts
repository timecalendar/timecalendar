import { IcalFetcher } from "modules/fetch/fetchers/ical-fetcher"
import grenetFirstDateRenamer from "modules/fetch/renamers/grenet-first-date-renamer"
import { univsmbReader } from "modules/fetch/schools/univsmb/univsmb-reader"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const univsmbStrategy = new SchoolStrategy({
  school: "univsmb",
  match: [/usmb[^/]*\.grenet\.fr/, "univ-smb.fr"],
  urlRenamers: [grenetFirstDateRenamer],
  fetcher: new IcalFetcher({ withRetries: true }),
  reader: univsmbReader,
})

export default univsmbStrategy
