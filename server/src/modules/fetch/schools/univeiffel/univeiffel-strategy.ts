import { univeiffelReader } from "modules/fetch/schools/univeiffel/univeiffel-reader"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const univeiffelStrategy = new SchoolStrategy({
  school: "univeiffel",
  match: ["univ-eiffel.fr"],
  reader: univeiffelReader,
})

export default univeiffelStrategy
