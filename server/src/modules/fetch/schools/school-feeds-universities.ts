import { celcatSheetReader } from "modules/fetch/readers/celcat-sheet"
import { hyperplanningReader } from "modules/fetch/readers/hyperplanning"
import { iutbordeauxmontaigneReader } from "modules/fetch/schools/iutbordeauxmontaigne/iutbordeauxmontaigne-reader"
import { SchoolFeed } from "modules/fetch/schools/school-feeds"
import { onirisReader } from "modules/fetch/schools/oniris/oniris-reader"
import { sorbonnenouvelleReader } from "modules/fetch/schools/sorbonnenouvelle/sorbonnenouvelle-reader"
import { univdauphineReader } from "modules/fetch/schools/univdauphine/univdauphine-reader"
import { univjfcReader } from "modules/fetch/schools/univjfc/univjfc-reader"
import { univlimogesReader } from "modules/fetch/schools/univlimoges/univlimoges-reader"
import { univnimesReader } from "modules/fetch/schools/univnimes/univnimes-reader"
import { univtoulouse1Reader } from "modules/fetch/schools/univtoulouse1/univtoulouse1-reader"

export const universitiesFeeds: SchoolFeed[] = [
  {
    school: "univavignon",
    hosts: ["edt-api.univ-avignon.fr"],
    reader: hyperplanningReader,
  },
  { school: "univnimes", hosts: ["web.unimes.fr"], reader: univnimesReader },
  {
    school: "univreims",
    hosts: ["caldav.univ-reims.fr"],
    reader: celcatSheetReader,
  },
  {
    school: "univpicardie",
    hosts: ["extra.u-picardie.fr"],
    reader: celcatSheetReader,
  },
  {
    school: "sorbonnenouvelle",
    hosts: ["planning.sorbonne-nouvelle.fr"],
    reader: sorbonnenouvelleReader,
  },
  {
    school: "univdauphine",
    hosts: ["ade.dauphine.psl.eu"],
    reader: univdauphineReader,
  },
  {
    school: "univtoulouse1",
    hosts: ["ade25-edt.ut-capitole.fr"],
    reader: univtoulouse1Reader,
  },
  {
    school: "univlimoges",
    hosts: ["planning.unilim.fr"],
    reader: univlimogesReader,
  },
  {
    school: "univjfc",
    hosts: ["adecampus2.univ-jfc.fr"],
    reader: univjfcReader,
  },
  {
    school: "oniris",
    hosts: ["calendarfeed.oniris-nantes.fr"],
    reader: onirisReader,
  },
  {
    school: "iutbordeauxmontaigne",
    hosts: ["edt.iut.u-bordeaux-montaigne.fr"],
    reader: iutbordeauxmontaigneReader,
  },
]
