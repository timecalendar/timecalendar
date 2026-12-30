import { TypeOrmExceptionFilter } from "@lyrolab/nest-shared/database"
import { INestApplicationContext } from "@nestjs/common"
import { NestExpressApplication } from "@nestjs/platform-express"
import { useContainer } from "class-validator"
import compression from "compression"
import { json, type NextFunction, type Request, type Response } from "express"
import helmet from "helmet"
import { measureAccountRequests } from "config/observability/account-requests"
import { countClientRequests } from "config/observability/client-requests"
import { timeImports } from "modules/import-failure/import-duration"
import { CustomValidationPipe } from "modules/shared/pipes/custom-validation.pipe"
import { noStore } from "modules/account/body/no-store"
import { readBody } from "modules/account/body/read-body"
import { reportSync } from "modules/sync/report/report-sync"

/**
 * Their answers are about one student. Without `no-store`, iOS writes them to the web
 * cache of the app, where they outlive "Remove from this phone".
 */
const PERSONAL_ROUTES = [
  "/v1/account",
  "/v1/closed-accounts",
  "/v1/sync",
  "/calendars",
  "/v1/calendars",
  "/calendar-logs",
  "/v1/calendar-logs",
  "/notification-subscription",
  "/schools/:schoolId/school-group/ical",
]

const configureMainApp = (
  module: INestApplicationContext,
  app: NestExpressApplication,
) => {
  useContainer(module, { fallbackOnErrors: true })
  app.set("trust proxy", ["loopback", "linklocal", "uniquelocal"])
  const parseMigrationReport = json({ limit: "16kb" })
  // Wrapped: Nest skips its global JSON parser when a layer named jsonParser exists.
  app.use(
    "/v1/migration-reports",
    (req: Request, res: Response, next: NextFunction) =>
      parseMigrationReport(req, res, next),
  )
  app.useGlobalPipes(
    new CustomValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  app.use(
    compression({
      level: 1,
      filter: (req, res) => {
        // Controllers that negotiate encoding themselves (and compute strong
        // ETags over the exact wire bytes) opt out so the middleware never
        // re-compresses an identity response into br/deflate under a mismatched ETag.
        if (res.locals?.skipCompression) return false
        return compression.filter(req, res)
      },
    }),
  )
  app.use(helmet({ contentSecurityPolicy: false }))
  // The only place that sets CORS. No allowedHeaders: the answer then allows
  // whichever headers the browser asks for, TimeCalendar-Client included.
  // Browsers keep it for two hours. Without `exposedHeaders`, a page does not see
  // how long to wait after a 429, the ETag of a conditional sync, or whether
  // a stale-while-revalidate refresh is still running in the background.
  app.enableCors({
    origin: "*",
    maxAge: 7200,
    exposedHeaders: ["Retry-After", "ETag", "X-Sync-Revalidating"],
  })
  app.use(countClientRequests())
  app.use("/calendars", timeImports())
  // `/v1/sync` has metrics of its own.
  app.use(["/v1/account", "/v1/closed-accounts"], measureAccountRequests())
  app.use(PERSONAL_ROUTES, noStore())
  app.use("/v1/account", readBody("100kb"))
  app.use("/v1/sync", reportSync(), readBody("1mb"))
  // Maps TypeORM EntityNotFoundError → 404 (e.g. findOneOrFail on a missing
  // row). Replaces the custom ErrorsInterceptor; same status, richer message
  // (includes the entity name when extractable).
  app.useGlobalFilters(new TypeOrmExceptionFilter())
}

export default configureMainApp
