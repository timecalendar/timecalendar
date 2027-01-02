import { NestExpressApplication } from "@nestjs/platform-express"
import request from "lib/supertest"
import { schoolGroupFactory } from "modules/school-group/factories/school-group.factory"
import { SchoolGroup } from "modules/school-group/models/school-group.entity"
import { SchoolGroupModule } from "modules/school-group/school-group.module"
import { schoolFactory } from "modules/school/factories/school.factory"
import createTestApp from "test-utils/create-test-app"
import { API_TOKEN } from "config/constants"
import { assertChanges } from "test-utils/typeorm/assert-changes"
import { DataSource } from "typeorm"

jest.mock("config/constants", () => ({
  ...jest.requireActual<object>("config/constants"),
  API_TOKEN: "operator-token",
}))

describe("SchoolGroupController", () => {
  let app: NestExpressApplication
  let dataSource: DataSource

  beforeAll(async () => {
    app = await createTestApp({ imports: [SchoolGroupModule] })
    dataSource = app.get(DataSource)
  })

  describe("GET /schools/:schoolId/school-group", () => {
    it("returns school groups", async () => {
      const schoolGroup = await schoolGroupFactory().create({
        groups: [{ text: "Group 1", value: "1", children: [] }],
      })
      const { body } = await request(app)
        .get(`/schools/${schoolGroup.school.id}/school-group`)
        .expect(200)
      expect(body).toBeDefined()
      expect(body.groups[0].text).toBe("Group 1")
    })

    it("negotiates br, gzip, and identity per Accept-Encoding q values", async () => {
      const schoolGroup = await schoolGroupFactory().create({
        groups: [
          { text: "Licence Informatique Étoile", value: "1", children: [] },
        ],
      })

      const plain = await request(app)
        .get(`/schools/${schoolGroup.school.id}/school-group`)
        .set("Accept-Encoding", "identity")
        .expect(200)
      const brotli = await request(app)
        .get(`/schools/${schoolGroup.school.id}/school-group`)
        .set("Accept-Encoding", "br, gzip")
        .expect(200)
      const brDisabled = await request(app)
        .get(`/schools/${schoolGroup.school.id}/school-group`)
        .set("Accept-Encoding", "br;q=0, gzip;q=1")
        .expect(200)

      expect(plain.headers["content-encoding"]).toBeUndefined()
      expect(plain.headers["vary"]).toMatch(/Accept-Encoding/i)
      expect(brotli.headers["content-encoding"]).toBe("br")
      expect(brotli.headers["vary"]).toMatch(/Accept-Encoding/i)
      expect(brotli.body).toEqual(plain.body)
      expect(brDisabled.headers["content-encoding"]).toBe("gzip")
      expect(brDisabled.body).toEqual(plain.body)
    })
  })

  describe("PUT /schools/:schoolId/school-group", () => {
    it("saves school groups", async () => {
      const school = await schoolFactory().create()
      await assertChanges(dataSource, [[SchoolGroup, 1]], () =>
        request(app)
          .put(`/schools/${school.id}/school-group`)
          .set("Authorization", `Bearer ${API_TOKEN}`)
          .send({
            groups: [{ text: "Group 1", value: "1", children: [] }],
            icalUrl: "https://url.com",
          })
          .expect(200),
      )
    })

    it.each([
      ["no token", undefined],
      ["another token", "Bearer wrong"],
    ])("refuses a request with %s", async (_name, authorization) => {
      const school = await schoolFactory().create()
      await assertChanges(dataSource, [[SchoolGroup, 0]], () => {
        const put = request(app).put(`/schools/${school.id}/school-group`)
        if (authorization) void put.set("Authorization", authorization)
        return put
          .send({
            groups: [{ text: "Group 1", value: "1", children: [] }],
            icalUrl: "https://url.com",
          })
          .expect(403)
      })
    })
  })

  describe("POST /schools/:schoolId/school-group/ical", () => {
    it("returns an URL from selected groups", async () => {
      const schoolGroup = await schoolGroupFactory().create()

      const { body } = await request(app)
        .post(`/schools/${schoolGroup.school.id}/school-group/ical`)
        .send({ groups: ["1", "2", "3"] })
        .expect(201)

      expect(body.url).toBe(
        "http://timecalendar.app/ical?project=1&resources=1,2,3&calType=ical&firstDate=2000-01-01&lastDate=2038-01-01",
      )
    })

    it("refuses groups that are not a list", async () => {
      const schoolGroup = await schoolGroupFactory().create()

      await request(app)
        .post(`/schools/${schoolGroup.school.id}/school-group/ical`)
        .send({ groups: "1" })
        .expect(400)
    })
  })
})
