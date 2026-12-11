import { SchoolsApi } from "@timecalendar/api-client"
import { createServerFn } from "@tanstack/react-start"
import { createApiInstance } from "@/lib/api"

// Server functions: the backend is called from the web server, during SSR and
// (through Start's RPC) on client-side navigation, like the Server Components
// these replace. The browser never needs CORS access to these endpoints.

export const getSchools = createServerFn({ method: "GET" }).handler(
  async () => {
    const { data } = await createApiInstance(SchoolsApi).findSchools()
    return data.schools
  },
)

const SCHOOL_SEO_URL_RE = /^\/(?:ecoles|universites)\/[^/\s]{1,180}$/

export const getSchool = createServerFn({ method: "GET" })
  .validator((seoUrl: string) => {
    if (typeof seoUrl !== "string" || !SCHOOL_SEO_URL_RE.test(seoUrl)) {
      throw new Error("Invalid school SEO URL")
    }
    return seoUrl
  })
  .handler(async ({ data: seoUrl }) => {
    const { data } = await createApiInstance(SchoolsApi).searchSchools({
      seoUrl,
    })
    return data[0] ?? null
  })
