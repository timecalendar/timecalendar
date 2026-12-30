import { mkdtempSync, rmSync } from "fs"
import { tmpdir } from "os"
import { join } from "path"
import { NestExpressApplication } from "@nestjs/platform-express"
import request from "lib/supertest"
import {
  EXPORT_GUIDE_CATALOGUE_DIRECTORY,
  ExportGuideCatalogueStore,
} from "modules/export-guide/stores/export-guide-catalogue.store"
import { schoolFactory } from "modules/school/factories/school.factory"
import { schoolProfileFactory } from "modules/school/factories/school-profile.factory"
import { SchoolModule } from "modules/school/school.module"
import createTestApp from "test-utils/create-test-app"

describe("SchoolController", () => {
  let app: NestExpressApplication
  const catalogueDirectory = mkdtempSync(
    join(tmpdir(), "school-controller-export-guides-"),
  )

  beforeAll(async () => {
    app = await createTestApp(
      { imports: [SchoolModule] },
      {
        overrides: [
          {
            provide: EXPORT_GUIDE_CATALOGUE_DIRECTORY,
            useValue: catalogueDirectory,
          },
        ],
      },
    )
  })

  afterAll(() => {
    rmSync(catalogueDirectory, { recursive: true, force: true })
  })

  describe("GET /schools", () => {
    it("serves schools after bootstrapping a fresh packaged catalogue", async () => {
      expect(app.get(ExportGuideCatalogueStore).capture().activeVersion).toBe(
        "2026-09-07.1",
      )
      await schoolFactory().create()
      const { body } = await request(app).get("/schools").expect(200)
      expect(body).toBeDefined()
      expect(body.schools.length).toBe(1)
      expect(body.schools[0].name).toBe("My Gaming Academia")
      expect(body.schools[0].exportGuide).toMatchObject({
        providerSlug: "groups",
        requireProgramme: false,
        requireConnect: false,
        catalogueVersion: expect.any(String),
      })
    })

    it("serializes an unknown provider without breaking the legacy field", async () => {
      await schoolFactory().create({ assistant: "future-provider" })
      const { body } = await request(app).get("/schools").expect(200)
      expect(body.schools[0].exportGuide.providerSlug).toBe("future-provider")
      expect(body.schools[0].assistant.slug).toBe("generic")
    })

    it("negotiates br, gzip, and identity per Accept-Encoding q values", async () => {
      await schoolFactory().create()

      const plain = await request(app)
        .get("/schools")
        .set("Accept-Encoding", "identity")
        .expect(200)
      const brotli = await request(app)
        .get("/schools")
        .set("Accept-Encoding", "br, gzip")
        .expect(200)
      const brDisabled = await request(app)
        .get("/schools")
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

    it("returns a weak ETag and 304 Not Modified when If-None-Match matches", async () => {
      await schoolFactory().create()
      const first = await request(app).get("/schools").expect(200)
      expect(first.headers.etag).toMatch(/^W\/"[A-Za-z0-9_-]+"$/)
      expect(first.headers["cache-control"]).toBe("public, max-age=300")
      expect(first.headers.vary).toContain("Accept-Encoding")

      const notModified = await request(app)
        .get("/schools")
        .set("If-None-Match", first.headers.etag)
        .expect(304)
      expect(notModified.text).toBe("")
      expect(notModified.headers.etag).toBe(first.headers.etag)
      expect(notModified.headers["cache-control"]).toBe("public, max-age=300")

      await request(app)
        .get("/schools")
        .set("If-None-Match", 'W/"different"')
        .expect(200)
    })
  })

  describe("GET /schools/:schoolId", () => {
    it("returns a school", async () => {
      const school = await schoolFactory().create()
      const { body } = await request(app)
        .get(`/schools/${school.id}`)
        .expect(200)
      expect(body).toBeDefined()
      expect(body.name).toBe("My Gaming Academia")
      expect(body.exportGuide.catalogueVersion).toEqual(expect.any(String))
    })

    it("preserves an unknown provider on a single school", async () => {
      const school = await schoolFactory().create({
        assistant: "future-provider",
      })
      const { body } = await request(app)
        .get(`/schools/${school.id}`)
        .expect(200)
      expect(body.exportGuide.providerSlug).toBe("future-provider")
      expect(body.assistant.slug).toBe("generic")
    })

    it("returns 400 for invalid UUID", async () => {
      await request(app).get("/schools/invalid-uuid").expect(400)
    })

    it("returns 404 for non-existent school", async () => {
      await request(app)
        .get("/schools/123e4567-e89b-12d3-a456-426614174000")
        .expect(404)
    })
  })

  describe("POST /schools/search", () => {
    it("returns no schools when no match", async () => {
      await schoolFactory().create({ seoUrl: "different-url" })
      const { body } = await request(app)
        .post("/schools/search")
        .send({ seoUrl: "test-url" })
        .expect(201)
      expect(body).toBeDefined()
      expect(body.length).toBe(0)
    })

    it("preserves an unknown provider in SEO search", async () => {
      await schoolFactory().create({
        seoUrl: "future-provider-school",
        assistant: "future-provider",
      })
      const { body } = await request(app)
        .post("/schools/search")
        .send({ seoUrl: "future-provider-school" })
        .expect(201)
      expect(body[0].exportGuide.providerSlug).toBe("future-provider")
      expect(body[0].assistant.slug).toBe("generic")
    })

    it("returns a school matching seoUrl", async () => {
      await schoolFactory().create({ seoUrl: "test-url" })
      const { body } = await request(app)
        .post("/schools/search")
        .send({ seoUrl: "test-url" })
        .expect(201)
      expect(body).toBeDefined()
      expect(body.length).toBe(1)
      expect(body[0].name).toBe("My Gaming Academia")
      expect(body[0].seoUrl).toBe("test-url")
      expect(body[0].exportGuide.catalogueVersion).toEqual(expect.any(String))
      expect(body[0].profile).toBeUndefined() // No profile associated
    })

    it("does not return hidden schools", async () => {
      await schoolFactory().create({ seoUrl: "test-url", visible: false })
      const { body } = await request(app)
        .post("/schools/search")
        .send({ seoUrl: "test-url" })
        .expect(201)
      expect(body).toBeDefined()
      expect(body.length).toBe(0)
    })

    it("returns multiple schools with same seoUrl", async () => {
      await schoolFactory().create({ seoUrl: "test-url", name: "School A" })
      await schoolFactory().create({ seoUrl: "test-url", name: "School B" })
      await schoolFactory().create({
        seoUrl: "different-url",
        name: "School C",
      })
      const { body } = await request(app)
        .post("/schools/search")
        .send({ seoUrl: "test-url" })
        .expect(201)
      expect(body).toBeDefined()
      expect(body.length).toBe(2)
      expect(body.map((s: any) => s.name).sort()).toEqual([
        "School A",
        "School B",
      ])
    })

    it("returns 400 for missing seoUrl", async () => {
      await request(app).post("/schools/search").send({}).expect(400)
    })

    it("returns 400 for empty seoUrl", async () => {
      await request(app)
        .post("/schools/search")
        .send({ seoUrl: "" })
        .expect(400)
    })

    it("returns 400 for non-string seoUrl", async () => {
      await request(app)
        .post("/schools/search")
        .send({ seoUrl: 123 })
        .expect(400)
    })

    it("transforms school data correctly", async () => {
      await schoolFactory().create({
        seoUrl: "test-url",
        name: "Test School",
        imageUrl: "test-image.jpg",
        assistant: "groups",
        fallbackAssistant: "select",
      })
      const { body } = await request(app)
        .post("/schools/search")
        .send({ seoUrl: "test-url" })
        .expect(201)
      expect(body).toBeDefined()
      expect(body.length).toBe(1)
      expect(body[0]).toMatchObject({
        name: "Test School",
        seoUrl: "test-url",
        assistant: expect.objectContaining({ slug: "groups" }),
        fallbackAssistant: expect.objectContaining({ slug: "select" }),
      })
      expect(body[0].imageUrl).toContain("test-image.jpg")
    })

    it("returns school with profile when profile exists", async () => {
      const school = await schoolFactory().create({
        seoUrl: "test-url",
        name: "Test School",
      })
      await schoolProfileFactory().associations({ school }).create()
      const { body } = await request(app)
        .post("/schools/search")
        .send({ seoUrl: "test-url" })
        .expect(201)
      expect(body).toBeDefined()
      expect(body.length).toBe(1)
      expect(body[0].profile).toBeDefined()
      expect(body[0].profile.campuses).toHaveLength(2)
      expect(body[0].profile.formations).toContain("Informatique")
    })
  })
})
