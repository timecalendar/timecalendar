import { univangersReader } from "modules/fetch/schools/univangers/univangers-reader"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const univangersStrategy = new SchoolStrategy({
  school: "univangers",
  match: ["univ-angers.fr"],
  reader: univangersReader,
})

export default univangersStrategy
