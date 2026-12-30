import "@/lib/zod-setup"
import { z } from "zod"

/** A school landing page path: `/ecoles/<slug>` or `/universites/<slug>`. */
export const schoolSeoUrlSchema = z
  .string()
  .regex(/^\/(?:ecoles|universites)\/[^/\s]{1,180}$/, "Invalid school SEO URL")
