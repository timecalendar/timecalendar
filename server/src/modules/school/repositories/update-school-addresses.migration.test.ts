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

  const read = async ({ id }: School) => {
    const { intranetUrl, assistant } = await dataSource
      .getRepository(School)
      .findOneByOrFail({ id })
    return { intranetUrl, assistant }
  }

  it.each(SCHOOL_CHANGES)(
    "changes the address and the guide of $code",
    async ({ code, address, guide }) => {
      const before = {
        intranetUrl: address
          ? `${address.from}page?login=invented&password=invented`
          : "https://ent.school.example/",
        assistant: guide?.from ?? "ade",
      }
      const school = await schoolFactory().create({ code, ...before })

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
    const school = await schoolFactory().create({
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
    const rows = [
      { code: "other", intranetUrl: "https://ent.uca.fr/", assistant: "ade" },
      {
        code: "uca",
        intranetUrl: "https://new.uca.fr/?from=https://ent.uca.fr/",
        assistant: "select",
      },
      { code: "esiee", intranetUrl: null, assistant: "ade" },
    ]
    for (const row of rows) {
      const school = await schoolFactory().create(row)
      await up()
      expect(await read(school)).toEqual({
        intranetUrl: row.intranetUrl,
        assistant: row.assistant,
      })
    }
  })
})
