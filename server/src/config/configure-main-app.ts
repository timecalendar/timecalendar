import { TypeOrmExceptionFilter } from "@lyrolab/nest-shared/database"
import { INestApplicationContext } from "@nestjs/common"
import { NestExpressApplication } from "@nestjs/platform-express"
import { useContainer } from "class-validator"
import compression from "compression"
import { json, type NextFunction, type Request, type Response } from "express"
import helmet from "helmet"
import { measureAccountRequests } from "config/observability/account-requests"
import { countClientRequests } from "config/observability/client-requests"
import { CustomValidationPipe } from "modules/shared/pipes/custom-validation.pipe"
import { readSyncBody } from "modules/sync/body/read-sync-body"
import { reportSync } from "modules/sync/report/report-sync"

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
  app.use(compression({ level: 1 }))
  app.use(helmet({ contentSecurityPolicy: false }))
  // The only place that sets CORS. No allowedHeaders: the answer then allows
  // whichever headers the browser asks for, TimeCalendar-Client included.
  // Browsers keep it for two hours. Without `exposedHeaders`, a page does not see
  // how long to wait after a 429.
  app.enableCors({
    origin: "*",
    maxAge: 7200,
    exposedHeaders: ["Retry-After"],
  })
  app.use(countClientRequests())
  // `/v1/sync` has metrics of its own.
  app.use(["/v1/account", "/v1/closed-accounts"], measureAccountRequests())
  app.use("/v1/sync", reportSync(), readSyncBody())
  // Maps TypeORM EntityNotFoundError → 404 (e.g. findOneOrFail on a missing
  // row). Replaces the custom ErrorsInterceptor; same status, richer message
  // (includes the entity name when extractable).
  app.useGlobalFilters(new TypeOrmExceptionFilter())
}

export default configureMainApp
