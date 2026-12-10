import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import {
  createExportGuideRepository,
  type ExportGuideLoadOutcome,
  type ExportGuideLocale,
  type ExportGuideSelector,
} from "@/features/export-guides/data"
import {
  type ImportJourneyAction,
  type ImportJourneyState,
} from "@/features/onboarding/draft"

import { createExportGuideJourneyCoordinator } from "./coordinator"
import { attemptBucket, emitExportGuideEvent } from "./telemetry"

export const exportGuideLocale = (
  language: string | undefined,
): ExportGuideLocale => (language?.toLowerCase().startsWith("fr") ? "fr" : "en")

const selectorKey = (selector: ExportGuideSelector): string =>
  selector.kind === "active"
    ? selector.kind
    : `${selector.kind}:${selector.catalogueVersion}`

export function useExportGuideLoad({
  state,
  dispatch,
  selector,
  onCatalogue,
}: {
  state: ImportJourneyState
  dispatch: (action: ImportJourneyAction) => void
  selector: ExportGuideSelector | null
  onCatalogue: (
    outcome: Exclude<ExportGuideLoadOutcome, { source: "none" }>,
  ) => void
}) {
  const { i18n } = useTranslation()
  const locale = exportGuideLocale(i18n.resolvedLanguage ?? i18n.language)
  const coordinator = useRef<ReturnType<
    typeof createExportGuideJourneyCoordinator
  > | null>(null)
  if (coordinator.current === null) {
    coordinator.current = createExportGuideJourneyCoordinator(
      createExportGuideRepository(),
    )
  }
  const mounted = useRef(true)
  const [busy, setBusy] = useState(false)
  const attempt = useRef(0)
  const activeRequest = useRef<{
    key: string
    promise: Promise<void>
    attempt: number
    draftRevision: number
  } | null>(null)
  const latest = useRef({ state, locale, selector, onCatalogue, dispatch })
  useEffect(() => {
    latest.current = { state, locale, selector, onCatalogue, dispatch }
  }, [dispatch, locale, onCatalogue, selector, state])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      coordinator.current?.cancel()
      // Leaving mid-request (Back) drops the response, so hand the journey back
      // to "draft": left "resolving", the next guide entry would never load and
      // would spin forever (G3-C6).
      const pending = activeRequest.current
      if (pending !== null) {
        activeRequest.current = null
        latest.current.dispatch({
          type: "cancel-resolution",
          attempt: pending.attempt,
          draftRevision: pending.draftRevision,
        })
      }
    }
  }, [])

  const load = () => {
    const current = latest.current
    if (current.state.phase === "empty" || current.selector === null) return
    const draftRevision = current.state.draftRevision
    const requestKey = `${draftRevision}:${current.locale}:${selectorKey(current.selector)}`
    if (activeRequest.current?.key === requestKey) {
      return activeRequest.current.promise
    }
    const nextAttempt = ++attempt.current
    setBusy(true)
    dispatch({
      type: "start-resolution",
      locale: current.locale,
      selector: current.selector,
      attempt: nextAttempt,
    })
    const promise = coordinator
      .current!.load({
        draftRevision,
        locale: current.locale,
        selector: current.selector,
      })
      .then(({ request, outcome }) => {
        const now = latest.current
        if (
          !mounted.current ||
          nextAttempt !== attempt.current ||
          now.state.phase === "empty" ||
          now.state.draftRevision !== request.draftRevision ||
          now.locale !== request.locale ||
          now.selector === null ||
          selectorKey(now.selector) !== selectorKey(request.selector)
        )
          return
        emitExportGuideEvent({
          name: "export_guide_catalogue_load",
          params: {
            outcome: outcome.source === "none" ? "blocked" : "success",
            source: outcome.source,
            locale: request.locale,
            schema_version: 1,
            cache_age_bucket: outcome.source === "lkg" ? "fresh" : "none",
            ...(outcome.source === "none"
              ? {}
              : { catalogue_version: outcome.catalogue.catalogueVersion }),
          },
        })
        if (outcome.source === "none") {
          emitExportGuideEvent({
            name: "export_guide_blocked",
            params: {
              failure: outcome.failure,
              cache_age_bucket: "unknown",
              locale: request.locale,
              schema_version: 1,
            },
          })
          dispatch({
            type: "block",
            locale: request.locale,
            selector: request.selector,
            failure: outcome.failure,
            attempt: nextAttempt,
            draftRevision,
          })
        } else {
          now.onCatalogue(outcome)
        }
      })
      .finally(() => {
        if (activeRequest.current?.key !== requestKey) return
        activeRequest.current = null
        if (mounted.current) setBusy(false)
      })
    activeRequest.current = {
      key: requestKey,
      promise,
      attempt: nextAttempt,
      draftRevision,
    }
    return promise
  }

  const retry = () => {
    const current = latest.current.state
    if (current.phase === "blocked") {
      emitExportGuideEvent({
        name: "export_guide_retry",
        params: {
          prior_failure: current.failure,
          attempt_bucket: attemptBucket(current.attempt + 1),
          lkg_availability: "unknown",
        },
      })
    }
    load()
  }

  return { locale, busy, load, retry }
}
