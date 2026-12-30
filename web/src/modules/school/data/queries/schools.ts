import { SchoolsApi, type SchoolForList } from "@timecalendar/api-client"
import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import { createApiInstance } from "@/lib/api"
import {
  toSchool,
  toSchoolSummary,
} from "@/modules/school/data/mappers/schools"
import type { School, SchoolSummary } from "@/modules/school/types/school"

// Server functions: the backend is called from the web server, during SSR and
// (through Start's RPC) on client-side navigation. The browser never needs CORS
// access to these endpoints. Route loaders call them so the school pages are
// server-rendered with their SEO metadata.

const CACHE_TTL_MS = 60_000
const MAX_SCHOOL_CACHE_ENTRIES = 500

type DirectorySnapshot = {
  schools: SchoolForList[]
  directory: SchoolSummary[]
  freshUntil: number
}

let directoryCache: DirectorySnapshot | null = null
let directoryInFlight: Promise<DirectorySnapshot> | null = null

const readDirectorySnapshot = (): Promise<DirectorySnapshot> => {
  if (directoryCache && Date.now() < directoryCache.freshUntil) {
    return Promise.resolve(directoryCache)
  }
  if (directoryInFlight) return directoryInFlight
  const request = createApiInstance(SchoolsApi)
    .findSchools()
    .then(({ data }) => {
      const snapshot: DirectorySnapshot = {
        schools: data.schools,
        directory: data.schools.map(toSchoolSummary),
        freshUntil: Date.now() + CACHE_TTL_MS,
      }
      directoryCache = snapshot
      return snapshot
    })
    .finally(() => {
      if (directoryInFlight === request) directoryInFlight = null
    })
  directoryInFlight = request
  return request
}

type SchoolEntry = { school: School; freshUntil: number }
const schoolCache = new Map<string, SchoolEntry>()
const schoolInFlight = new Map<string, Promise<School | null>>()

const rememberSchool = (seoUrl: string, school: School) => {
  if (
    schoolCache.size >= MAX_SCHOOL_CACHE_ENTRIES &&
    !schoolCache.has(seoUrl)
  ) {
    const oldest = schoolCache.keys().next().value
    if (oldest !== undefined) schoolCache.delete(oldest)
  }
  schoolCache.set(seoUrl, { school, freshUntil: Date.now() + CACHE_TTL_MS })
}

const readSchoolBySeoUrl = (seoUrl: string): Promise<School | null> => {
  const cached = schoolCache.get(seoUrl)
  if (cached && Date.now() < cached.freshUntil) {
    return Promise.resolve(cached.school)
  }
  const pending = schoolInFlight.get(seoUrl)
  if (pending) return pending
  const request = createApiInstance(SchoolsApi)
    .searchSchools({ seoUrl })
    .then(({ data }) => {
      const raw = data[0]
      if (!raw) return null
      const school = toSchool(raw)
      rememberSchool(seoUrl, school)
      return school
    })
    .finally(() => {
      if (schoolInFlight.get(seoUrl) === request) schoolInFlight.delete(seoUrl)
    })
  schoolInFlight.set(seoUrl, request)
  return request
}

/** Every visible school, as the generated client returns them. */
export const getSchools = createServerFn({ method: "GET" }).handler(
  async () => (await readDirectorySnapshot()).schools,
)

/** The school directory: every visible school, mapped for its card. */
export const getSchoolDirectory = createServerFn({ method: "GET" }).handler(
  async () => (await readDirectorySnapshot()).directory,
)

/** A school landing page path: `/ecoles/<slug>` or `/universites/<slug>`. */
export const schoolSeoUrlSchema = z
  .string()
  .regex(/^\/(?:ecoles|universites)\/[^/\s]{1,180}$/, "Invalid school SEO URL")

/** The school behind a landing page path, or `null` when there is none. */
export const getSchool = createServerFn({ method: "GET" })
  .validator(schoolSeoUrlSchema)
  .handler(({ data: seoUrl }) => readSchoolBySeoUrl(seoUrl))
