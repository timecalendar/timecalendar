import { inspect } from "node:util"
import { createTelemetrySdk } from "@lyrolab/nest-shared/observability"
import { createTelemetryOptions } from "config/observability/telemetry-options"

// Runs in a process of its own: the instrumentations must start before Nest,
// Postgres and Redis. Everything that leaves the server is kept and returned.

const { SYNC_FIXTURE_DATABASE, SYNC_FIXTURE_REQUESTS } = process.env

export type FixtureRequest = { subject: string; body: string }

export type Left = {
  error?: string
  statuses: number[]
  answers: string[]
  traces: string
  metrics: string
  logs: string
  redis: string
}

const everythingIn = (value: unknown) =>
  inspect(value, {
    depth: null,
    maxArrayLength: null,
    maxStringLength: null,
    breakLength: Infinity,
  })

const createKeeper = () => {
  const kept: string[] = []
  return {
    kept,
    exporter: {
      export: (items: unknown, done: (result: { code: number }) => void) => {
        kept.push(everythingIn(items))
        done({ code: 0 })
      },
      forceFlush: () => Promise.resolve(),
      shutdown: () => Promise.resolve(),
    },
  }
}

/** Queues and limits: whatever the server tells Redis. */
const keepRedisCommands = async () => {
  const { Redis } = await import("ioredis")
  const commands: string[] = []
  const send = Redis.prototype.sendCommand
  Redis.prototype.sendCommand = function (command, stream) {
    commands.push(everythingIn([command.name, command.args]))
    return send.call(this, command, stream)
  }
  return commands
}

async function run(): Promise<Left> {
  const [traces, metrics, logs] = [
    createKeeper(),
    createKeeper(),
    createKeeper(),
  ]
  const sdk = createTelemetrySdk(
    createTelemetryOptions(),
    { OTEL_ENABLED: "true" },
    {
      trace: () => traces.exporter,
      metric: () => metrics.exporter,
      log: () => logs.exporter,
    },
  )!
  sdk.start()
  const redis = await keepRedisCommands()

  const { ConsoleLogger } = await import("@nestjs/common")
  const { Test } = await import("@nestjs/testing")
  const { TypeOrmModule } = await import("@nestjs/typeorm")
  const { COMMON_IMPORTS } = await import("common-imports")
  const { default: configureMainApp } =
    await import("config/configure-main-app")
  const { NotOfferedGuard } = await import("modules/account/not-offered.guard")
  const { SyncModule } = await import("modules/sync/sync.module")
  const { TestAccountTokens } =
    await import("test-utils/account/test-account-tokens")
  const { testEntities } =
    await import("test-utils/typeorm/typeorm-test-module")

  const tokens = new TestAccountTokens()
  NotOfferedGuard.prototype.canActivate = () => true as never
  const module = await Test.createTestingModule({
    imports: [
      ...COMMON_IMPORTS,
      TypeOrmModule.forRoot({
        type: "postgres",
        url: SYNC_FIXTURE_DATABASE,
        entities: testEntities,
      }),
      SyncModule,
    ],
  })
    .overrideProvider(tokens.override.provide)
    .useValue(tokens.override.useValue)
    .compile()
  const app = module.createNestApplication<
    Parameters<typeof configureMainApp>[1]
  >({ logger: new ConsoleLogger() })
  configureMainApp(module, app)
  await app.listen(0, "127.0.0.1")

  const statuses: number[] = []
  const answers: string[] = []
  const requests = JSON.parse(SYNC_FIXTURE_REQUESTS!) as FixtureRequest[]
  for (const { subject, body } of requests) {
    const answer = await fetch(`${await app.getUrl()}/v1/sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: tokens.header({ subject }),
      },
      body,
    })
    statuses.push(answer.status)
    answers.push(await answer.text())
  }
  await app.close()
  await sdk.shutdown()
  return {
    statuses,
    answers,
    traces: traces.kept.join("\n"),
    metrics: metrics.kept.join("\n"),
    logs: logs.kept.join("\n"),
    redis: redis.join("\n"),
  }
}

void run()
  .catch((error: unknown) => ({
    error: error instanceof Error ? error.stack : String(error),
  }))
  .then((left) => process.send?.(left, () => process.disconnect?.()))
