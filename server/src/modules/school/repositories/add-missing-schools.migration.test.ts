import { NestExpressApplication } from "@nestjs/platform-express"
import { AddMissingSchools1797000000000 } from "migrations/1797000000000-AddMissingSchools"
import {
  MISSING_SCHOOLS,
  type MissingSchool,
} from "migrations/data/1797000000000-missing-schools"
import { schoolFactory } from "modules/school/factories/school.factory"
import { SchoolProfile } from "modules/school/models/entities/school-profile.entity"
import { School } from "modules/school/models/school.entity"
import { SchoolModule } from "modules/school/school.module"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

describe("AddMissingSchools1797000000000", () => {
  let app: NestExpressApplication
  let dataSource: DataSource
  const migration = new AddMissingSchools1797000000000()

  beforeAll(async () => {
    app = await createTestApp({ imports: [SchoolModule] })
    dataSource = app.get(DataSource)
  })

  afterAll(async () => {
    await app.close()
  })

  const up = () =>
    dataSource.transaction(({ queryRunner }) => migration.up(queryRunner!))

  const readAll = () =>
    dataSource
      .getRepository(School)
      .find({ relations: ["profile"], withDeleted: true })

  it("adds each school with its page, and adds nothing the second time", async () => {
    await up()
    const added = await readAll()
    const byCode = (a: { code: string }, b: { code: string }) =>
      a.code < b.code ? -1 : 1
    expect(added).toHaveLength(MISSING_SCHOOLS.length)
    expect([...added].sort(byCode)).toMatchObject(
      [...MISSING_SCHOOLS].sort(byCode),
    )
    expect(added.every(({ visible }) => visible)).toBe(true)

    await up()
    expect(await readAll()).toEqual(added)
    expect(await dataSource.getRepository(SchoolProfile).count()).toBe(
      MISSING_SCHOOLS.length,
    )
  })

  it("leaves a school that exists as it is, even hidden, deleted or renamed", async () => {
    const [byCode, hidden, deleted, byPage] = MISSING_SCHOOLS
    await schoolFactory().create({ code: byCode.code, name: "By hand" })
    await schoolFactory().create({ code: hidden.code, visible: false })
    await schoolFactory().create({
      code: deleted.code,
      deletedAt: new Date("2026-11-01T12:00Z"),
    })
    await schoolFactory().create({
      code: "other",
      seoUrl: `${byPage.seoUrl}/`,
    })
    const before = await readAll()

    await up()

    const after = await readAll()
    expect(after).toHaveLength(MISSING_SCHOOLS.length)
    expect(after).toEqual(expect.arrayContaining(before))
    expect(after.map(({ code }) => code)).not.toContain(byPage.code)
  })
})

describe("MISSING_SCHOOLS", () => {
  const isPublicAddress = (address: string) => {
    const { protocol, username, password, search } = new URL(address)
    return (
      protocol === "https:" &&
      username + password === "" &&
      !/login|password|data|token/i.test(search)
    )
  }

  const problemsOf = ({ code, profile, ...school }: MissingSchool) => {
    const checks = {
      seoUrl: /^\/(ecoles|universites)\/[a-z0-9-]+$/.test(school.seoUrl),
      imageUrl: school.imageUrl === `/schools/${code}.png`,
      imageUrlDark: [`/schools/${code}-dark.png`, null].includes(
        school.imageUrlDark,
      ),
      assistant: ["ade", "celcat", "generic", "hplanning"].includes(
        school.assistant,
      ),
      siteUrl: isPublicAddress(school.siteUrl),
      intranetUrl: isPublicAddress(school.intranetUrl),
      description: profile.description.length <= 500,
      campuses: profile.campuses.length <= 10,
      formations: profile.formations.length <= 6,
      domains: profile.domains.length <= 5,
      tags: profile.tags.length <= 6,
      excellenceTitle: profile.excellenceTitle.length <= 100,
      excellenceDescription: profile.excellenceDescription.length <= 300,
      campusLocationContext: profile.campusLocationContext.length <= 100,
      dashes: !/[–—]/.test(JSON.stringify({ school, profile })),
    }
    return Object.entries(checks)
      .filter(([, passes]) => !passes)
      .map(([field]) => `${code}: ${field}`)
  }

  it("opens public addresses only and fits the school page", () => {
    expect(MISSING_SCHOOLS.flatMap(problemsOf)).toEqual([])
  })

  it("has each code and each page address once", () => {
    const count = (key: "code" | "seoUrl") =>
      new Set(MISSING_SCHOOLS.map((school) => school[key])).size
    expect([count("code"), count("seoUrl")]).toEqual([
      MISSING_SCHOOLS.length,
      MISSING_SCHOOLS.length,
    ])
  })
})
