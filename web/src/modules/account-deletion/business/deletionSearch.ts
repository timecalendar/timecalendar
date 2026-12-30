import "@/lib/zod-setup"
import { z } from "zod"
import { SIGN_IN_NOTICES } from "@/lib/session/returnPath"

/** Why a sign-in came back without a session, from the address. */
export const deletionSearch = z.object({
  notice: z.enum(SIGN_IN_NOTICES).optional().catch(undefined),
})
