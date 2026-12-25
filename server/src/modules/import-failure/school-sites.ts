import { TimetableSoftware } from "modules/import-failure/import-failure.model"

/** A site tells which version of ADE it is. Its links do not. */
export type SiteSoftware = Exclude<TimetableSoftware, TimetableSoftware.Ade>

export type SchoolSite = {
  /** Set when every page of the site is this software, its home page too. */
  software?: SiteSoftware
  /** The page that gives the link, when it is not the one students paste. */
  linkPage?: string
  /**
   * The school gives no link that works: the export is closed, asks for a login,
   * or stays empty. A link of these sites is still tried first.
   */
  schoolOnly?: true
}

/** What we know of the sites of schools, by host. */
export const SCHOOL_SITES: Readonly<Record<string, SchoolSite>> = {
  "edt.univ-lyon1.fr": { software: TimetableSoftware.AdeNew },
  "plannings.ube.fr": { software: TimetableSoftware.AdeNew },
  "gestion-edt.ube.fr": { software: TimetableSoftware.AdeNew },
  "planning.univ-rennes.fr": { software: TimetableSoftware.AdeNew },
  "ade25-edt.ut-capitole.fr": { software: TimetableSoftware.AdeNew },
  "edt.institut-agro-montpellier.fr": { software: TimetableSoftware.AdeNew },
  "polytech-sorbonne.adesoft.com": { software: TimetableSoftware.AdeNew },
  "proseconsult.umontpellier.fr": { software: TimetableSoftware.AdeOld },

  "edt.univ-tlse3.fr": {
    software: TimetableSoftware.Celcat,
    linkPage: "https://edt.univ-tlse3.fr/icalfeed/",
  },
  "celcat.u-bordeaux.fr": {
    software: TimetableSoftware.Celcat,
    linkPage: "https://celcat.u-bordeaux.fr/ICalFeed/",
  },
  "edt.uvsq.fr": { software: TimetableSoftware.Celcat },
  "horaire.vinci.be": {
    software: TimetableSoftware.Celcat,
    linkPage: "https://ical.vinci.be/",
  },
  "ical.vinci.be": {
    software: TimetableSoftware.Celcat,
    linkPage: "https://ical.vinci.be/",
  },
  "extra.u-picardie.fr": {
    software: TimetableSoftware.Celcat,
    linkPage: "https://extra.u-picardie.fr/celcat-feed/",
  },
  "calendar.oniris-nantes.fr": {
    software: TimetableSoftware.Celcat,
    linkPage: "https://calendarfeed.oniris-nantes.fr/",
  },
  "calendarfeed.oniris-nantes.fr": {
    software: TimetableSoftware.Celcat,
    linkPage: "https://calendarfeed.oniris-nantes.fr/",
  },
  "edt.institut-agro-rennes-angers.fr": {
    software: TimetableSoftware.Celcat,
    linkPage: "https://edt.institut-agro-rennes-angers.fr/flux/",
  },

  "planning.unilim.fr": { schoolOnly: true },
  "edt.universite-paris-saclay.fr": {
    software: TimetableSoftware.Celcat,
    schoolOnly: true,
  },
  "edt-ics.universite-paris-saclay.fr": { schoolOnly: true },
  "celcat.univ-tlse2.fr": {
    software: TimetableSoftware.Celcat,
    schoolOnly: true,
  },
  "celcat-calendar.cyu.fr": {
    software: TimetableSoftware.Celcat,
    schoolOnly: true,
  },
  "celcat-web.u-paris2.fr": {
    software: TimetableSoftware.Celcat,
    schoolOnly: true,
  },
  "web.ade.sciencespo-rennes.fr": { schoolOnly: true },
  "ade.inspe-paris.fr": { schoolOnly: true },
  "genie.usherbrooke.ca": { schoolOnly: true },
}
