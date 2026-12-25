import enseaStrategy from "modules/fetch/schools/ensea/ensea-strategy"
import esieeStrategy from "modules/fetch/schools/esiee/esiee-strategy"
import uboStrategy from "modules/fetch/schools/ubo/ubo-strategy"
import univamuStrategy from "modules/fetch/schools/univamu/univamu-strategy"
import univangersStrategy from "modules/fetch/schools/univangers/univangers-strategy"
import univbourgogneStrategy from "modules/fetch/schools/univbourgogne/univbourgogne-strategy"
import univeiffelStrategy from "modules/fetch/schools/univeiffel/univeiffel-strategy"
import univlehavreStrategy from "modules/fetch/schools/univlehavre/univlehavre-strategy"
import univlyon1Strategy from "modules/fetch/schools/univlyon1/univlyon1-strategy"
import univorleansStrategy from "modules/fetch/schools/univorleans/univorleans-strategy"
import univpoitiersStrategy from "modules/fetch/schools/univpoitiers/univpoitiers-strategy"
import univrennes1Strategy from "modules/fetch/schools/univrennes1/univrennes1-strategy"
import univrouenStrategy from "modules/fetch/schools/univrouen/univrouen-strategy"
import univsmbStrategy from "modules/fetch/schools/univsmb/univsmb-strategy"
import upecStrategy from "modules/fetch/schools/upec/upec-strategy"

const strategies = [
  enseaStrategy,
  esieeStrategy,
  univamuStrategy,
  univangersStrategy,
  univbourgogneStrategy,
  univeiffelStrategy,
  univlehavreStrategy,
  univlyon1Strategy,
  univorleansStrategy,
  univpoitiersStrategy,
  univrennes1Strategy,
  univrouenStrategy,
  univsmbStrategy,
  upecStrategy,
  // The first match wins, by school or by link. Last, so that a student of Brest
  // who imports from another school keeps the rules of that school.
  uboStrategy,
]

export default strategies
