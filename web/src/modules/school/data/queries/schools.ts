import "@/lib/zod-setup"
import { SchoolsApi } from "@timecalendar/api-client"
import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import { createApiInstance } from "@/lib/api"
import {
  toSchool,
  toSchoolSummary,
} from "@/modules/school/data/mappers/schools"

// Server functions: the backend is called from the web server, during SSR and
// (through Start's RPC) on client-side navigation. The browser never needs CORS
// access to these endpoints. Route loaders call them so the school pages are
// server-rendered with their SEO metadata.

/** Every visible school, as the generated client returns them. */
export const getSchools = createServerFn({ method: "GET" }).handler(
  async () => {
    const { data } = await createApiInstance(SchoolsApi).findSchools()
    return data.schools
  },
)

/** The school directory: every visible school, mapped for its card. */
export const getSchoolDirectory = createServerFn({ method: "GET" }).handler(
  async () => {
    const { data } = await createApiInstance(SchoolsApi).findSchools()
    return data.schools.map(toSchoolSummary)
  },
)

/** A school landing page path: `/ecoles/<slug>` or `/universites/<slug>`. */
export const schoolSeoUrlSchema = z
  .string()
  .regex(/^\/(?:ecoles|universites)\/[^/\s]{1,180}$/, "Invalid school SEO URL")

/** The school behind a landing page path, or `null` when there is none. */
export const getSchool = createServerFn({ method: "GET" })
  .validator(schoolSeoUrlSchema)
  .handler(async ({ data: seoUrl }) => {
    const { data } = await createApiInstance(SchoolsApi).searchSchools({
      seoUrl,
    })
    const school = data[0]
    return school ? toSchool(school) : null
  })
