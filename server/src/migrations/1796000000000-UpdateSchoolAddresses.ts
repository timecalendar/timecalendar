import { MigrationInterface, QueryRunner } from "typeorm"

type Change = {
  code: string
  /** The server the current address opens, and the address that replaces it. */
  address?: { from: string; to: string }
  /** The guide that explains the export of the calendar. */
  guide?: { from: string; to: string }
}

const EIFFEL = "https://edt-consult.univ-eiffel.fr/direct/"

export const SCHOOL_CHANGES: Change[] = [
  {
    code: "univsmb",
    address: {
      from: "https://ade6-usmb-ro.grenet.fr/",
      to: "https://ade-usmb-ro.grenet.fr/direct/",
    },
  },
  {
    code: "insastrasbourg",
    address: {
      from: "http://edt.insa-strasbourg.fr/",
      to: "https://edt.insa-strasbourg.fr/direct/index.jsp",
    },
  },
  {
    code: "esiee",
    address: { from: "https://planif.esiee.fr/", to: EIFFEL },
  },
  {
    code: "univeiffel",
    address: { from: "https://edt.univ-eiffel.fr/", to: EIFFEL },
  },
  {
    // Université Paris Cité
    code: "univparisdiderot",
    address: {
      from: "http://planning.medecine.univ-paris-diderot.fr/",
      to: "https://adeconsult.app.u-pariscite.fr/direct/myplanning.jsp",
    },
    guide: { from: "hplanning", to: "ade" },
  },
  {
    code: "univangers",
    address: {
      from: "http://www.univ-angers.fr/",
      to: "https://edt.univ-angers.fr/edt/groupes",
    },
    guide: { from: "celcat", to: "generic" },
  },
  {
    code: "univrennes2",
    address: {
      from: "https://ade-rennes.univ-rennes2.fr/",
      to: "https://tempo.univ-rennes2.fr",
    },
    guide: { from: "ade", to: "generic" },
  },
  {
    code: "univlille",
    guide: { from: "celcat", to: "ade" },
  },
  {
    code: "univtoulon",
    address: {
      from: "https://ent.univ-tln.fr/",
      to: "https://edt.univ-tln.fr",
    },
  },
  {
    // Université Clermont Auvergne
    code: "uca",
    address: {
      from: "https://ent.uca.fr/",
      to: "https://edt.uca.fr/direct/myplanning.jsp",
    },
    guide: { from: "generic", to: "ade" },
  },
  {
    code: "unistra",
    address: {
      from: "https://ent.unistra.fr/",
      to: "https://monemploidutemps.unistra.fr",
    },
  },
  {
    code: "univorleans",
    guide: { from: "generic", to: "ade" },
  },
  {
    code: "umontpellier",
    address: {
      from: "https://proseconsult.umontpellier.fr/",
      to: "https://app.umontpellier.fr/prose-etudiant/protected/planning",
    },
  },
]

/** Long after the last change of these rows, and before we read them. */
export const UNCHANGED_SINCE = "2026-12-01"

/**
 * Opens the page where students find their timetable today, with the guide that
 * matches it. A row that no longer holds what we saw, or that somebody changed
 * since, is left alone as a whole.
 */
export class UpdateSchoolAddresses1796000000000 implements MigrationInterface {
  name = "UpdateSchoolAddresses1796000000000"

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const { code, address, guide } of SCHOOL_CHANGES)
      await queryRunner.query(
        `UPDATE "school"
        SET "intranetUrl" = COALESCE($2, "intranetUrl"),
          "assistant" = COALESCE($3, "assistant")
        WHERE "code" = $1
          AND "updatedAt" < $6
          AND ($4::text IS NULL OR starts_with(rtrim("intranetUrl", '/') || '/', $4))
          AND ($5::text IS NULL OR "assistant" = $5)`,
        [
          code,
          address?.to ?? null,
          guide?.to ?? null,
          address?.from ?? null,
          guide?.from ?? null,
          UNCHANGED_SINCE,
        ],
      )
  }

  /**
   * Puts nothing back. Some of the former addresses held a shared login, which
   * must not be written in this public repository, and none of them is useful.
   */
  public async down(): Promise<void> {}
}
