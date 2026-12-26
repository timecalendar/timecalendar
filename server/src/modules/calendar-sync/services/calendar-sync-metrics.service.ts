import { Injectable } from "@nestjs/common"
import meter from "config/observability/meter"
import { inSeconds } from "config/observability/in-seconds"
import {
  boundHosts,
  UpstreamDomain,
} from "config/observability/upstream-domain"
import {
  CalendarFetchOutcome,
  CalendarFetchFinalDisposition,
} from "modules/fetch/models/calendar-fetch-failure"

export type CalendarSyncMetricAttributes = {
  school: string
  domain: UpstreamDomain
  status: "success" | "error"
  error_type?: string
  action: "create" | "update"
}

export type CalendarSyncOutcome =
  | "success"
  | "partial_deadline"
  | "client_cancelled"
  | "error"

export type CalendarSyncPhase =
  | "candidate_selection"
  | "calendar_work"
  | "diff_persist"
  | "response_hydration"

@Injectable()
export class CalendarSyncMetricsService {
  private readonly counter = meter.createCounter("calendar_sync_total", {
    // All labels are bounded to keep VictoriaMetrics cardinality finite:
    //   school     - school code slug (enum-like)
    //   domain     - reviewed provider domain | "custom" | "invalid"
    //   status     - "success" | "error"
    //   error_type - the exception's name/class (bounded; never the raw message)
    //   action     - "create" | "update"
    description:
      "Count of calendar syncs (all labels bounded for cardinality safety)",
    unit: "{requests}",
  })

  add(attributes: CalendarSyncMetricAttributes) {
    this.counter.add(1, attributes)
  }

  private readonly batchDuration = meter.createHistogram(
    "calendar_sync_batch_duration_seconds",
    inSeconds("Duration of a user calendar-sync batch"),
  )
  private readonly phaseDuration = meter.createHistogram(
    "calendar_sync_phase_duration_seconds",
    inSeconds("Duration of a bounded calendar-sync phase"),
  )
  private readonly batchCalendarCount = meter.createHistogram(
    "calendar_sync_batch_calendars",
    { unit: "{calendars}", description: "Calendar counts per sync batch" },
  )
  private readonly activeUpstream = meter.createLevel(
    "calendar_sync_upstream_active",
    { unit: "{operations}", description: "Currently active upstream fetches" },
  )
  private readonly attemptCounter = meter.createCounter(
    "calendar_sync_upstream_attempt_total",
    { unit: "{attempts}", description: "Upstream transport attempts" },
  )
  private readonly fetchOutcomeCounter = meter.createCounter(
    "calendar_sync_fetch_outcome_total",
    {
      unit: "{fetches}",
      description:
        "Final classified upstream fetch outcomes, by host of the school",
    },
  )
  private readonly boundedHost = boundHosts()
  private readonly outcomeCounter = meter.createCounter(
    "calendar_sync_batch_outcome_total",
    { unit: "{batches}", description: "Terminal sync batch outcomes" },
  )

  recordBatch(
    durationMs: number,
    outcome: CalendarSyncOutcome,
    counts: { selected: number; started: number; completed: number },
    background: boolean,
  ) {
    this.batchDuration.record(durationMs / 1_000, { outcome, background })
    this.outcomeCounter.add(1, { outcome, background })
    for (const state of ["selected", "started", "completed"] as const)
      this.batchCalendarCount.record(counts[state], { state, background })
  }

  async measurePhase<T>(phase: CalendarSyncPhase, work: () => Promise<T>) {
    const startedAt = performance.now()
    try {
      return await work()
    } finally {
      this.phaseDuration.record((performance.now() - startedAt) / 1_000, {
        phase,
      })
    }
  }

  upstreamStarted() {
    this.activeUpstream.add(1)
  }

  upstreamCompleted() {
    this.activeUpstream.add(-1)
  }

  recordAttempt() {
    this.attemptCounter.add(1)
  }

  recordFetchOutcome(
    classification: CalendarFetchOutcome,
    disposition: CalendarFetchFinalDisposition,
    { url, action }: { url: string; action: "create" | "update" },
  ) {
    // A calendar that was already saved comes from a host that gave one before.
    const isProven = action === "update" || classification === "success"
    this.fetchOutcomeCounter.add(1, {
      classification,
      disposition,
      action,
      host: this.boundedHost(url, isProven),
    })
  }
}
