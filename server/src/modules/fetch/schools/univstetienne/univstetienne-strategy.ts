import { univstetienneReader } from "modules/fetch/schools/univstetienne/univstetienne-reader"
import { matchHost } from "modules/fetch/strategies/match-host"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const univstetienneStrategy = new SchoolStrategy({
  school: "univstetienne",
  match: [matchHost("univ-st-etienne.fr")],
  reader: univstetienneReader,
})

export default univstetienneStrategy
