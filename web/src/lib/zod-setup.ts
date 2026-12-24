import { z } from "zod"

// Zod compiles schemas with `new Function` when the browser allows it. The
// content policy forbids it, and even the attempt is reported as a violation.
z.config({ jitless: true })
