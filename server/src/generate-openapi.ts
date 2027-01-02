// Writes openapi/openapi.json. Nothing is instantiated, so it needs no database,
// no Redis and no secret: `pnpm run generate:openapi` makes the dummy Firebase key
// that config/firebase reads on import.
// Must run from the built dist (`nest build`): the @nestjs/swagger CLI plugin
// (nest-cli.json) injects response/property schemas at compile time, so a
// ts-node run would emit a spec missing everything the runtime serves.
// No dotenv here: a developer's .env would override the test env profile.

import { generateOpenApi } from "@lyrolab/nest-shared/openapi"
import { join } from "path"
import { AppModule } from "app.module"
import { openApiOptions } from "config/swagger"

const outputPath =
  process.env.OPENAPI_OUTPUT_PATH ??
  join(__dirname, "..", "..", "openapi", "openapi.json")

generateOpenApi(AppModule, { ...openApiOptions, outputPath })
  .then(() => {
    console.log(`OpenAPI spec written to ${outputPath}`)
    process.exit(0)
  })
  .catch((error) => {
    console.error("Failed to generate the OpenAPI spec.")
    console.error(error)
    process.exit(1)
  })
