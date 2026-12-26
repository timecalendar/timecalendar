import { hyperplanningReader } from "modules/fetch/readers/hyperplanning"
import { synapsesReader } from "modules/fetch/readers/synapses"
import { enibReader } from "modules/fetch/schools/enib/enib-reader"
import { epitaReader } from "modules/fetch/schools/epita/epita-reader"
import { insalyonReader } from "modules/fetch/schools/insalyon/insalyon-reader"
import { insarouenReader } from "modules/fetch/schools/insarouen/insarouen-reader"
import { polytechsorbonneReader } from "modules/fetch/schools/polytechsorbonne/polytechsorbonne-reader"
import { esieaReader } from "modules/fetch/schools/esiea/esiea-reader"
import { eniseReader } from "modules/fetch/schools/enise/enise-reader"
import { institutagrorennesangersReader } from "modules/fetch/schools/institutagrorennesangers/institutagrorennesangers-reader"
import { institutagromontpellierReader } from "modules/fetch/schools/institutagromontpellier/institutagromontpellier-reader"
import { centralelyonReader } from "modules/fetch/schools/centralelyon/centralelyon-reader"
import { insatoulouseReader } from "modules/fetch/schools/insatoulouse/insatoulouse-reader"
import { efreiReader } from "modules/fetch/schools/efrei/efrei-reader"
import { telecomsaintetienneReader } from "modules/fetch/schools/telecomsaintetienne/telecomsaintetienne-reader"
import { SchoolFeed } from "modules/fetch/schools/school-feeds"

export const engineeringFeeds: SchoolFeed[] = [
  {
    school: "agroparistech",
    hosts: ["synapses.agroparistech.fr"],
    reader: synapsesReader,
  },
  {
    school: "telecomparis",
    hosts: ["synapses.telecom-paris.fr"],
    reader: synapsesReader,
  },
  {
    school: "insarouen",
    hosts: ["cocktail.insa-rouen.fr", "edt.insa-rouen.fr"],
    reader: insarouenReader,
  },
  {
    school: "insalyon",
    hosts: ["ade-outils.insa-lyon.fr"],
    reader: insalyonReader,
  },
  { school: "enib", hosts: ["edt.enib.fr"], reader: enibReader },
  {
    school: "polytechsorbonne",
    hosts: ["polytech-sorbonne.adesoft.com"],
    reader: polytechsorbonneReader,
  },
  { school: "epita", hosts: ["zeus.ionis-it.com"], reader: epitaReader },
  {
    school: "enscm",
    hosts: ["edt.enscm.fr"],
    reader: hyperplanningReader,
  },
  {
    school: "esiea",
    hosts: ["sand.esiea.fr"],
    reader: esieaReader,
  },
  {
    school: "enise",
    hosts: ["edt.enise.fr"],
    reader: eniseReader,
  },
  {
    school: "insacvl",
    hosts: ["edt.insa-cvl.fr"],
    reader: hyperplanningReader,
  },
  {
    school: "institutagrorennesangers",
    hosts: ["edt.institut-agro-rennes-angers.fr"],
    reader: institutagrorennesangersReader,
  },
  {
    school: "institutagromontpellier",
    hosts: ["edt.institut-agro-montpellier.fr"],
    reader: institutagromontpellierReader,
  },
  {
    school: "centralelyon",
    hosts: ["ical-scol.ec-lyon.fr"],
    reader: centralelyonReader,
  },
  {
    school: "insatoulouse",
    hosts: ["edt.insa-toulouse.fr"],
    reader: insatoulouseReader,
  },
  {
    school: "efrei",
    hosts: ["www.myefrei.fr"],
    reader: efreiReader,
  },
  {
    school: "telecomsaintetienne",
    hosts: ["calendar.telecomste.fr"],
    reader: telecomsaintetienneReader,
  },
]
