import { HttpException, Injectable } from "@nestjs/common"
import { classifyUpstreamDomain } from "config/observability/upstream-domain"
import { SpanStatusCode, trace } from "@opentelemetry/api"
import { addMinutes } from "date-fns"
import { DetectCalendarChangeService } from "modules/calendar-log/services/detect-calendar-change.service"
import { CreateCalendarRepDto } from "modules/calendar-sync/models/dto/create-calendar-rep.dto"
import { CreateCalendarDto } from "modules/calendar-sync/models/dto/create-calendar.dto"
import { CalendarFailureRepository } from "modules/calendar-sync/repositories/calendar-failure.repository"
import { withCalendarSyncSpan } from "modules/calendar-sync/calendar-sync-tracing"
import {
  CalendarSyncContext,
  isCalendarSyncAbort,
  throwIfCalendarSyncAborted,
} from "modules/calendar-sync/models/calendar-sync-context"
import { CalendarEventHelper } from "modules/calendar/helpers/calendar-event.helper"
import { withoutLoginCodes } from "modules/shared/http/login-code"
import { normalizeCalendarName } from "modules/calendar/helpers/calendar-name"
import { CalendarEvent } from "modules/calendar/models/calendar-event.model"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { CalendarContentRepository } from "modules/calendar/repositories/calendar-content.repository"
import { CalendarRepository } from "modules/calendar/repositories/calendar.repository"
import { CalendarRefreshService } from "modules/calendar/services/calendar-refresh.service"
import { DEFAULT_MIN_SYNC_INTERVAL_MINUTES } from "modules/fetch/constants"
import { CalendarSource } from "modules/fetch/models/calendar-source"
import { FetchService } from "modules/fetch/services/fetch.service"
import { SchoolRepository } from "modules/school/repositories/school.repository"
import { toErrorType } from "modules/shared/utils/to-error-type"
import { idToEntity } from "modules/shared/utils/typeorm/id-to-entity"
import {
  buildInitialSubjects,
  SubjectService,
} from "modules/subject/services/subject.service"
import { nanoid } from "nanoid"
import { CalendarSyncFailure } from "modules/calendar-sync/models/calendar-sync-failure"
import {
  CalendarFetchFailure,
  CalendarFetchClassification,
  answerOf,
  classifyCalendarFailure,
  finalDispositionOf,
  NoCalendarEventsError,
} from "modules/fetch/models/calendar-fetch-failure"
import { ImportFailedException } from "modules/import-failure/import-failure"
import { openPastedLink } from "modules/import-failure/open-pasted-link"
import {
  IMPORT_ATTEMPTS,
  IMPORT_FETCH_BUDGET_MS,
} from "modules/calendar-sync/calendar-sync.constants"
import { CalendarSyncMetricsService } from "./calendar-sync-metrics.service"

type CalendarForSync = Pick<Calendar, "url"> & Partial<Omit<Calendar, "url">>

type FullFetchedEvents =
  | {
      ok: true
      notModified?: false
      events: CalendarEvent[]
      commitValidators?: (
        contentVersion?: string | null,
        verifiedPreviousVersion?: string | null,
      ) => void
    }
  | {
      ok: false
      error: unknown
      classification: CalendarFetchClassification
    }

type FetchedEvents =
  | FullFetchedEvents
  | {
      ok: true
      notModified: true
      commitValidators?: (
        contentVersion?: string | null,
        verifiedPreviousVersion?: string | null,
      ) => void
    }

export type CalendarSyncOptions = CalendarSyncContext & {
  /**
   * When `false`, skips the trailing `calendarRepository.findOne(id)` reload
   * (which hydrates full `CalendarContent`). Callers that discard the return
   * value or only need `token` save a full multi-MB DB roundtrip.
   */
  returnFullEntity?: boolean
}

@Injectable()
export class CalendarSyncService {
  private readonly tracer = trace.getTracer("calendar-sync")

  constructor(
    private readonly fetchService: FetchService,
    private readonly schoolRepository: SchoolRepository,
    private readonly calendarRepository: CalendarRepository,
    private readonly calendarContentRepository: CalendarContentRepository,
    private readonly calendarEventHelper: CalendarEventHelper,
    private readonly subjectService: SubjectService,
    private readonly calendarFailureRepository: CalendarFailureRepository,
    private readonly calendarSyncMetricsService: CalendarSyncMetricsService,
    private readonly detectCalendarChangeService: DetectCalendarChangeService,
    private readonly calendarRefreshService: CalendarRefreshService,
  ) {}

  async createCalendar(body: CreateCalendarDto): Promise<CreateCalendarRepDto> {
    const { url, schoolId, schoolName, name } = body

    // Both timestamps are placeholders overwritten by `saveCalendar` at the end
    // of this same sync. `syncPlannedAt` has to be one of them: without it the
    // insert takes the column's `now()` default and the row is briefly due,
    // which would let a concurrent request fetch a brand-new calendar twice.
    const now = new Date()
    const token = nanoid()
    await this.sync(
      {
        token,
        school: schoolId ? idToEntity(schoolId) : undefined,
        schoolName: schoolId
          ? null
          : schoolName && withoutLoginCodes(schoolName),
        url,
        customData: null,
        // The DTO already trimmed a supplied name; this is the last line before a
        // NOT NULL column, so an omitted one still has to become "".
        name: normalizeCalendarName(name),
        lastUpdatedAt: now,
        syncPlannedAt: addMinutes(now, DEFAULT_MIN_SYNC_INTERVAL_MINUTES),
      },
      { returnFullEntity: false },
    )

    return { token }
  }

  async sync(calendar: CalendarForSync, context: CalendarSyncOptions = {}) {
    const { id, url, school } = calendar
    const isNewCalendar = !id
    const action = isNewCalendar ? "create" : "update"
    const upstreamDomain = classifyUpstreamDomain(url)
    const returnFullEntity = context.returnFullEntity ?? true

    return this.tracer.startActiveSpan(
      "calendar.sync",
      {
        attributes: {
          action,
          "upstream.domain": upstreamDomain,
        },
      },
      async (span) => {
        try {
          throwIfCalendarSyncAborted(context.signal)
          const source = { url }
          const code = school?.code ?? (await this.findSchoolCode(school?.id))
          const boundedSchool =
            code && /^[a-z0-9_-]{1,64}$/.test(code) ? code : "unknown"
          span.setAttribute("school", boundedSchool)
          const minSyncIntervalMinutes =
            this.fetchService.getMinSyncIntervalMinutes(source, code)
          if (id && !calendar.syncPlannedAt) {
            throw new Error(
              "Existing calendar sync requires syncPlannedAt metadata",
            )
          }
          const originalSyncPlannedAt = calendar.syncPlannedAt
          const claimed =
            id &&
            (await this.calendarRepository.claimSyncIfDue(
              id,
              minSyncIntervalMinutes,
            ))
          if (id && !claimed) {
            span.setStatus({ code: SpanStatusCode.OK })
            if (!returnFullEntity) {
              return calendar as Calendar
            }
            return await this.calendarRepository.findOne(id)
          }

          const fetchContext = {
            ...context,
            onAttempt: () => this.calendarSyncMetricsService.recordAttempt(),
          }
          const shouldCheckVersion =
            Boolean(id) &&
            (typeof this.fetchService.hasValidator !== "function" ||
              this.fetchService.hasValidator(id!, source, code))
          const persistedContentVersion = shouldCheckVersion
            ? await this.findPersistedContentVersion(id!)
            : null
          let fetchedEvents: FetchedEvents
          let pastedLink:
            | Awaited<ReturnType<CalendarSyncService["fetchPastedLink"]>>
            | undefined
          try {
            this.calendarSyncMetricsService.upstreamStarted()
            try {
              if (isNewCalendar)
                pastedLink = await this.fetchPastedLink(url, code, fetchContext)
              fetchedEvents =
                pastedLink?.opened ??
                (await this.fetchEvents(
                  source,
                  code,
                  fetchContext,
                  id,
                  persistedContentVersion,
                ))
              if (fetchedEvents.ok && fetchedEvents.notModified && id) {
                const confirmedVersion =
                  await this.findPersistedContentVersion(id)
                if (
                  !confirmedVersion ||
                  confirmedVersion !== persistedContentVersion
                ) {
                  this.fetchService.invalidateValidators?.(id, source, code)
                  fetchedEvents = await this.fetchEvents(
                    source,
                    code,
                    fetchContext,
                    id,
                    null,
                  )
                }
              }
              if (fetchedEvents.ok) {
                this.calendarSyncMetricsService.recordFetchOutcome(
                  "success",
                  "success",
                  { url: pastedLink?.link ?? url, action },
                )
              } else {
                this.calendarSyncMetricsService.recordFetchOutcome(
                  fetchedEvents.classification,
                  finalDispositionOf(fetchedEvents.classification),
                  { url, action },
                )
              }
            } catch (error) {
              if (isCalendarSyncAbort(error, context.signal))
                this.calendarSyncMetricsService.recordFetchOutcome(
                  "cancelled",
                  "cancelled",
                  { url, action },
                )
              throw error
            } finally {
              this.calendarSyncMetricsService.upstreamCompleted()
            }
            throwIfCalendarSyncAborted(context.signal)
          } catch (error) {
            if (
              id &&
              claimed &&
              originalSyncPlannedAt &&
              isCalendarSyncAbort(error, context.signal)
            ) {
              await this.calendarRepository.restoreSyncPlan(
                id,
                originalSyncPlannedAt,
              )
            }
            throw error
          }

          const count = (failure?: { error: unknown }) =>
            this.calendarSyncMetricsService.add({
              school: boundedSchool,
              domain: upstreamDomain,
              status: failure ? "error" : "success",
              error_type: failure && toErrorType(failure.error),
              action,
            })
          if (!fetchedEvents.ok) count(fetchedEvents)

          if (!fetchedEvents.ok && pastedLink?.importFailure) {
            // Any thrown value: read the Error-like fields when they exist.
            const error = fetchedEvents.error as
              | {
                  name?: unknown
                  message?: unknown
                  stack?: unknown
                  error?: unknown
                }
              | null
              | undefined
            const serializedError = {
              name: error?.name ?? null,
              message: error?.message ?? null,
              stack: error?.stack ?? null,
              error: error?.error ?? null,
            }
            await this.calendarFailureRepository.create(
              url,
              JSON.stringify(
                Object.fromEntries(
                  Object.entries(serializedError).filter(([, v]) => v != null),
                ),
              ),
            )
            throw fetchedEvents.error instanceof HttpException
              ? new ImportFailedException(
                  fetchedEvents.error,
                  pastedLink.importFailure,
                )
              : fetchedEvents.error
          }

          const link = pastedLink?.link ?? url
          let savedCalendar: Calendar
          try {
            savedCalendar = await withCalendarSyncSpan(
              "calendar_sync.diff_persist",
              () =>
                this.calendarSyncMetricsService.measurePhase(
                  "diff_persist",
                  () =>
                    this.saveCalendar(
                      { ...calendar, url: link },
                      fetchedEvents,
                      this.fetchService.getMinSyncIntervalMinutes(
                        { url: link },
                        code,
                      ),
                      context.signal,
                      returnFullEntity,
                    ),
                ),
            )
          } catch (error) {
            if (id) {
              this.fetchService.invalidateValidators?.(id, { url: link }, code)
            }
            const isAbort = isCalendarSyncAbort(error, context.signal)
            // A calendar that was read and not saved is not refreshed. The
            // database can also fail after the deadline, so only the error tells.
            if (fetchedEvents.ok && !isCalendarSyncAbort(error))
              count({ error })
            if (id && claimed && originalSyncPlannedAt && isAbort) {
              await this.calendarRepository.restoreSyncPlan(
                id,
                originalSyncPlannedAt,
              )
            }
            throw error
          }
          if (!fetchedEvents.ok)
            throw new CalendarSyncFailure(
              fetchedEvents.classification,
              fetchedEvents.error,
            )

          if (fetchedEvents.commitValidators) {
            if (fetchedEvents.notModified) {
              const committedVersion = id
                ? await this.findPersistedContentVersion(id).catch(() => null)
                : persistedContentVersion
              fetchedEvents.commitValidators(
                committedVersion ?? persistedContentVersion,
                persistedContentVersion,
              )
            } else if (id) {
              const committedVersion = await this.findPersistedContentVersion(
                id,
              ).catch(() => null)
              if (committedVersion) {
                fetchedEvents.commitValidators(committedVersion)
              } else {
                this.fetchService.invalidateValidators?.(
                  id,
                  { url: link },
                  code,
                )
              }
            }
          }
          count()
          span.setStatus({ code: SpanStatusCode.OK })
          return savedCalendar
        } catch (error) {
          span.setAttribute("error.type", toErrorType(error))
          span.setStatus({ code: SpanStatusCode.ERROR })
          throw error
        } finally {
          span.end()
        }
      },
    )
  }

  private async saveCalendar(
    calendar: CalendarForSync,
    fetched: FetchedEvents,
    minSyncIntervalMinutes: number,
    signal?: AbortSignal,
    returnFullEntity = true,
  ) {
    let calendarId = calendar.id
    const isUpdate = !!calendarId

    // Fast path for brand-new calendars: atomically insert calendar, content,
    // and initial subjects in a single PostgreSQL CTE, then record refresh
    // evidence best-effort after commit so a failing or locked
    // `calendar_refresh` table can never roll back calendar creation.
    if (
      !isUpdate &&
      fetched.ok &&
      !fetched.notModified &&
      typeof this.calendarRepository.createInitialCalendar === "function"
    ) {
      throwIfCalendarSyncAborted(signal)
      const subjects = buildInitialSubjects(fetched.events)
      calendarId = await this.calendarRepository.createInitialCalendar({
        token: calendar.token ?? nanoid(),
        name: calendar.name ?? "",
        schoolName: calendar.schoolName ?? null,
        url: calendar.url,
        customData: calendar.customData ?? null,
        schoolId: calendar.school?.id ?? calendar.schoolId ?? null,
        syncPlannedAt: calendar.syncPlannedAt ?? null,
        lastAccessedAt: calendar.lastAccessedAt ?? null,
        events: fetched.events,
        subjects,
        minSyncIntervalMinutes,
      })

      await this.calendarRefreshService.recordSuccess(calendarId, calendar.url)

      if (!returnFullEntity) {
        return { ...calendar, id: calendarId } as Calendar
      }
      return this.calendarRepository.findOne(calendarId)
    }

    if (!isUpdate) {
      const savedCalendar = await this.calendarRepository.save({
        ...calendar,
        content: undefined, // content is set just after
      })
      calendarId = savedCalendar.id
    }

    if (fetched.ok) {
      // There is no asynchronous boundary between this gate and transaction
      // entry. Once invoked, the content and CalendarLog transaction settles.
      throwIfCalendarSyncAborted(signal)

      if (fetched.notModified) {
        await Promise.all([
          typeof this.calendarContentRepository.touchExportedAt === "function"
            ? this.calendarContentRepository.touchExportedAt(
                calendarId!,
                new Date(),
              )
            : Promise.resolve(),
          this.calendarRepository.recordSyncAttempt(
            calendarId!,
            minSyncIntervalMinutes,
            { succeeded: true },
          ),
          this.calendarRefreshService.recordSuccess(calendarId!, calendar.url),
        ])
      } else {
        const { events } = fetched
        if (
          isUpdate ||
          typeof this.calendarContentRepository.insertInitial !== "function"
        ) {
          // Content + its CalendarLog commit together (design D4): a crash between
          // the two can no longer lose a detected change, and a job retry re-diffs
          // old-vs-new because the old content was not overwritten.
          await this.calendarContentRepository.saveWithTransaction(
            calendarId!,
            { events },
            async (manager, previousContent) => {
              // Without classes before, all of them would be told as new.
              if (isUpdate && previousContent) {
                await this.detectCalendarChangeService.detectAndLogChanges(
                  manager,
                  calendarId!,
                  previousContent.events,
                  events,
                )
              }
            },
          )
        } else {
          await this.calendarContentRepository.insertInitial(
            calendarId!,
            events,
          )
        }

        await Promise.all([
          this.subjectService.syncEventSubjects(calendarId!, events),
          this.calendarRepository.recordSyncAttempt(
            calendarId!,
            minSyncIntervalMinutes,
            { succeeded: true },
          ),
          this.calendarRefreshService.recordSuccess(calendarId!, calendar.url),
        ])
      }
    } else {
      // Also written when the fetch failed: a university that is down must not be
      // retried on every client request.
      await Promise.all([
        this.calendarRepository.recordSyncAttempt(
          calendarId!,
          minSyncIntervalMinutes,
          { succeeded: false },
        ),
        this.calendarRefreshService.recordFailure(
          { ...calendar, id: calendarId! },
          answerOf(fetched),
        ),
      ])
    }

    if (!returnFullEntity) {
      return { ...calendar, id: calendarId! } as Calendar
    }
    return this.calendarRepository.findOne(calendarId!)
  }

  private fetchPastedLink(
    pasted: string,
    code: string | null,
    context: CalendarSyncContext,
  ) {
    const importEffort = {
      endsAt: Date.now() + IMPORT_FETCH_BUDGET_MS,
      attemptsLeft: IMPORT_ATTEMPTS,
    }
    return openPastedLink(pasted, (url) =>
      this.fetchEvents({ url }, code, { ...context, importEffort }),
    )
  }

  private fetchEvents(
    source: CalendarSource,
    code: string | null,
    context: CalendarSyncContext,
  ): Promise<FullFetchedEvents>
  private fetchEvents(
    source: CalendarSource,
    code: string | null,
    context: CalendarSyncContext,
    calendarId: string | undefined,
    contentVersion?: string | null,
  ): Promise<FetchedEvents>
  private async fetchEvents(
    source: CalendarSource,
    code: string | null,
    context: CalendarSyncContext,
    calendarId?: string,
    contentVersion?: string | null,
  ): Promise<FetchedEvents> {
    try {
      let fetchedEvents: Awaited<ReturnType<FetchService["fetchEvents"]>>
      let commitValidators:
        | ((contentVersion?: string | null) => void)
        | undefined

      if (
        calendarId &&
        typeof this.fetchService.fetchEventsConditional === "function"
      ) {
        const result = await this.fetchService.fetchEventsConditional(
          source,
          code,
          context,
          calendarId,
          contentVersion,
        )
        if (result.notModified) {
          return {
            ok: true,
            notModified: true,
            commitValidators: result.commitValidators,
          }
        }
        fetchedEvents = result.events
        commitValidators = result.commitValidators
      } else {
        fetchedEvents = await this.fetchService.fetchEvents(
          source,
          code,
          undefined,
          context,
        )
      }
      if (fetchedEvents.length === 0) throw new NoCalendarEventsError()

      const len = fetchedEvents.length
      const exportedAt = new Date()
      const events = new Array<CalendarEvent>(len)
      for (let i = 0; i < len; i++) {
        const ev = fetchedEvents[i]
        events[i] = {
          uid: ev.uid,
          title: ev.title,
          startsAt: ev.start,
          endsAt: ev.end,
          location: ev.location,
          allDay: ev.allDay,
          description: ev.description,
          teachers: ev.teachers,
          tags: ev.tags,
          type: ev.type,
          fields: ev.fields,
          exportedAt,
          source: ev.source,
        }
      }

      return { ok: true, events, commitValidators }
    } catch (err) {
      if (isCalendarSyncAbort(err, context.signal)) throw err
      return {
        ok: false,
        error: err,
        classification:
          err instanceof CalendarFetchFailure
            ? err.classification
            : classifyCalendarFailure({ error: err }),
      }
    }
  }

  private async findSchoolCode(schoolId?: string) {
    if (!schoolId) return null
    if (typeof this.schoolRepository.findCodeById === "function") {
      return this.schoolRepository.findCodeById(schoolId)
    }
    const school = await this.schoolRepository.findOneOrFail(schoolId)
    return school.code
  }

  private async findPersistedContentVersion(
    calendarId: string,
  ): Promise<string | null> {
    if (
      typeof this.calendarRepository.findPersistedContentVersion !== "function"
    ) {
      return null
    }
    return this.calendarRepository.findPersistedContentVersion(calendarId)
  }
}
