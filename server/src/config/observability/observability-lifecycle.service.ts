import { BeforeApplicationShutdown, Injectable } from "@nestjs/common"
import { HttpAdapterHost } from "@nestjs/core"
import { JobEventsListenerService } from "modules/job-run/services/job-events-listener.service"
import { shutdownObservability } from "./tracer"

// Kubernetes kills the pod after 30 seconds, and the last export needs 5.
const MAX_WAIT_MS = 10_000

@Injectable()
export class ObservabilityLifecycleService implements BeforeApplicationShutdown {
  constructor(
    private readonly http: HttpAdapterHost,
    private readonly jobs: JobEventsListenerService,
  ) {}

  /**
   * The last export comes after the last requests and jobs, to count them too.
   * Nest closes both again later, and finds them closed.
   */
  async beforeApplicationShutdown() {
    let timer: NodeJS.Timeout | undefined
    await Promise.race([
      Promise.allSettled([this.http.httpAdapter?.close(), this.jobs.stop()]),
      new Promise((resolve) => {
        timer = setTimeout(resolve, MAX_WAIT_MS)
      }),
    ])
    clearTimeout(timer)
    await shutdownObservability()
  }
}
