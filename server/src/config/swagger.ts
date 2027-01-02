import {
  createOpenApiDocument,
  type OpenApiDocumentOptions,
} from "@lyrolab/nest-shared/openapi"
import { NestExpressApplication } from "@nestjs/platform-express"
import { SwaggerModule } from "@nestjs/swagger"
import { SYNC_UNIONS } from "modules/sync/models/sync-message.model"

export const openApiOptions: OpenApiDocumentOptions = {
  title: "TimeCalendar",
  description: "TimeCalendar API",
  version: "1.0.0",
  // Not `bearerAuth`, which asks for a token on every route: most are public.
  customize: (builder) => builder.addBearerAuth(),
  transform: (document) => {
    // The database-backed health endpoint is an internal dependency/readiness
    // probe, not part of the public contract. nest-shared's controller cannot be
    // annotated here, so strip /health explicitly.
    delete document.paths["/health"]
    // Nest cannot name a union by itself. The messages of `POST /v1/sync` refer to
    // these two.
    document.components = {
      ...document.components,
      schemas: { ...document.components?.schemas, ...SYNC_UNIONS },
    }
  },
}

export const setupSwagger = (app: NestExpressApplication) => {
  SwaggerModule.setup("api", app, createOpenApiDocument(app, openApiOptions))
}
