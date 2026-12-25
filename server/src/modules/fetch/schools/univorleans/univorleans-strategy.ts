import { univorleansReader } from "modules/fetch/schools/univorleans/univorleans-reader"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const univorleansStrategy = new SchoolStrategy({
  school: "univorleans",
  match: ["univ-orleans.fr"],
  reader: univorleansReader,
})

export default univorleansStrategy
