import { NestExpressApplication } from "@nestjs/platform-express"
import {
  SCHOOL_CHANGES,
  UpdateSchoolAddresses1796000000000,
} from "migrations/1796000000000-UpdateSchoolAddresses"
import { schoolFactory } from "modules/school/factories/school.factory"
import { getSchoolAssistant } from "modules/school/models/school-assistant.model"
import { School } from "modules/school/models/school.entity"
import { SchoolModule } from "modules/school/school.module"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

describe("UpdateSchoolAddresses1796000000000", () => {
  let app: NestExpressApplication
  let dataSource: DataSource
  const migration = new UpdateSchoolAddresses1796000000000()

  beforeAll(async () => {
    app = await createTestApp({ imports: [SchoolModule] })
    dataSource = app.get(DataSource)
  })

  afterAll(async () => {
    await app.close()
  })

  const up = async () => {
    const runner = dataSource.createQueryRunner()
    try {
      await migration.up(runner)
    } finally {
      await runner.release()
    }
  }

  const create = (row: {
    code: string
    intranetUrl: string | null
    assistant: string
    updatedAt?: Date
  }) =>
    schoolFactory().create({ updatedAt: new Date("2026-11-01T12:00Z"), ...row })

  const read = async ({ id }: School) => {
    const { intranetUrl, assistant } = await dataSource
      .getRepository(School)
      .findOneByOrFail({ id })
    return { intranetUrl, assistant }
  }

  it("changes these schools only, to these guides", () => {
    expect(
      Object.fromEntries(
        SCHOOL_CHANGES.map(({ code, guide }) => [code, guide?.to ?? null]),
      ),
    ).toEqual({
      univsmb: null,
      insastrasbourg: null,
      esiee: null,
      univeiffel: null,
      univparisdiderot: "ade",
      univangers: "generic",
      univrennes2: "generic",
      univlille: "ade",
      univtoulon: null,
      uca: "ade",
      unistra: null,
      univorleans: "ade",
      umontpellier: null,
    })
  })

  it.each(SCHOOL_CHANGES)(
    "changes the address and the guide of $code",
    async ({ code, address, guide }) => {
      const before = {
        intranetUrl: address
          ? `${address.from}page?login=invented&password=invented`
          : "https://ent.school.example/",
        assistant: guide?.from ?? "ade",
      }
      const school = await create({ code, ...before })

      await up()
      const after = {
        intranetUrl: address?.to ?? before.intranetUrl,
        assistant: guide?.to ?? before.assistant,
      }
      expect(await read(school)).toEqual(after)
      expect(getSchoolAssistant(after.assistant)).not.toBeNull()

      await up()
      await migration.down()
      expect(await read(school)).toEqual(after)
    },
  )

  it("changes an address without a slash at the end", async () => {
    const school = await create({
      code: "uca",
      intranetUrl: "https://ent.uca.fr",
      assistant: "generic",
    })
    await up()
    expect((await read(school)).intranetUrl).toBe(
      "https://edt.uca.fr/direct/myplanning.jsp",
    )
  })

  it("leaves other schools and changed rows alone", async () => {
    const uca = {
      code: "uca",
      intranetUrl: "https://ent.uca.fr/",
      assistant: "generic",
    }
    const rows = [
      { ...uca, code: "other" },
      { ...uca, intranetUrl: "https://new.uca.fr/?from=https://ent.uca.fr/" },
      { ...uca, intranetUrl: "https://ent.uca.fr.school.example/" },
      { ...uca, assistant: "select" },
      { ...uca, updatedAt: new Date("2026-12-02T12:00Z") },
      { code: "esiee", intranetUrl: null, assistant: "ade" },
    ]
    for (const row of rows) {
      const school = await create(row)
      await up()
      expect(await read(school)).toEqual({
        intranetUrl: row.intranetUrl,
        assistant: row.assistant,
      })
    }
  })
})
