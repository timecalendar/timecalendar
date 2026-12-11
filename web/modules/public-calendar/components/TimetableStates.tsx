import {
  CalendarArrowUp,
  CalendarOff,
  CalendarX2,
  RefreshCw,
  WifiOff,
} from "lucide-react"
import Link from "next/link"
import type { ReactNode } from "react"
import { formatShortDate } from "@/modules/public-calendar/helpers/format.ts"

function StateCard({
  icon,
  title,
  children,
  action,
}: {
  icon: ReactNode
  title: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center rounded-3xl bg-white px-6 py-10 text-center shadow-sm ring-1 ring-black/5">
      <div className="mb-5 flex size-16 items-center justify-center rounded-2xl bg-brand/10 text-brand">
        {icon}
      </div>
      <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      <div className="mt-2 text-sm leading-relaxed text-gray-500">
        {children}
      </div>
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  )
}

const primaryButton =
  "inline-flex items-center gap-2 rounded-full bg-brand-dark px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-brand-darker disabled:cursor-wait disabled:opacity-70 focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:outline-none"

export function NotFoundState() {
  return (
    <div
      lang="fr"
      className="flex min-h-screen items-center justify-center bg-[#f8f6f7] px-4"
    >
      <StateCard
        icon={<CalendarOff className="size-8" aria-hidden />}
        title="Emploi du temps introuvable"
        action={
          <Link href="/" className={primaryButton}>
            Découvrir TimeCalendar
          </Link>
        }
      >
        Ce lien de partage n’est plus valide ou l’emploi du temps a été
        supprimé. Demandez un nouveau lien à la personne qui vous l’a envoyé.
      </StateCard>
    </div>
  )
}

export function ErrorState({
  onRetry,
  retrying,
}: {
  onRetry: () => void
  retrying: boolean
}) {
  return (
    <div
      lang="fr"
      className="flex min-h-screen items-center justify-center bg-[#f8f6f7] px-4"
    >
      <StateCard
        icon={<WifiOff className="size-8" aria-hidden />}
        title="Chargement impossible"
        action={
          <button
            type="button"
            onClick={onRetry}
            disabled={retrying}
            aria-busy={retrying}
            className={primaryButton}
          >
            <RefreshCw
              className={`size-4 ${retrying ? "animate-spin" : ""}`}
              aria-hidden
            />
            {retrying ? "Chargement…" : "Réessayer"}
          </button>
        }
      >
        L’emploi du temps n’a pas pu être chargé. Vérifiez votre connexion puis
        réessayez.
      </StateCard>
    </div>
  )
}

export function EmptyWeekState({
  nextWeekStart,
  onJumpToWeek,
}: {
  nextWeekStart: Date | null
  onJumpToWeek: (weekStart: Date) => void
}) {
  return (
    <StateCard
      icon={<CalendarX2 className="size-8" aria-hidden />}
      title="Aucun cours cette semaine"
      action={
        nextWeekStart ? (
          <button
            type="button"
            onClick={() => onJumpToWeek(nextWeekStart)}
            className={primaryButton}
          >
            <CalendarArrowUp className="size-4" aria-hidden />
            Semaine du {formatShortDate(nextWeekStart)}
          </button>
        ) : null
      }
    >
      {nextWeekStart
        ? "Profitez-en ! Les prochains cours reprennent plus tard."
        : "Aucun cours n’est prévu dans les semaines à venir."}
    </StateCard>
  )
}

function Bone({ className }: { className: string }) {
  return (
    <div className={`animate-pulse rounded-lg bg-gray-200/80 ${className}`} />
  )
}

export function TimetableSkeleton() {
  return (
    <div
      lang="fr"
      className="min-h-screen bg-[#f8f6f7]"
      aria-busy="true"
      aria-label="Chargement de l’emploi du temps"
    >
      <div className="border-b border-black/5 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 md:px-6">
          <div className="flex items-center gap-3">
            <Bone className="size-9 rounded-xl" />
            <div className="flex flex-col gap-2">
              <Bone className="h-5 w-48" />
              <Bone className="h-4 w-32" />
            </div>
            <div className="ml-auto flex gap-2">
              <Bone className="size-10 rounded-full md:w-32" />
              <Bone className="size-10 rounded-full md:w-40" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Bone className="h-9 w-24 rounded-full md:w-36" />
            <Bone className="h-9 w-28 rounded-full" />
            <Bone className="h-9 w-24 rounded-full md:w-36" />
            <Bone className="ml-auto hidden h-5 w-40 md:block" />
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-7xl px-4 py-4 md:px-6">
        <div className="flex gap-2 md:hidden">
          {Array.from({ length: 7 }, (_, index) => (
            <Bone key={index} className="h-16 flex-1 rounded-2xl" />
          ))}
        </div>
        <div className="mt-4 flex flex-col gap-3 md:hidden">
          {Array.from({ length: 4 }, (_, index) => (
            <Bone key={index} className="h-20 w-full rounded-2xl" />
          ))}
        </div>
        <div className="hidden rounded-3xl bg-white p-4 shadow-sm ring-1 ring-black/5 md:block">
          <div className="grid grid-cols-[3.5rem_repeat(5,1fr)] gap-2">
            <div />
            {Array.from({ length: 5 }, (_, index) => (
              <Bone key={index} className="h-10" />
            ))}
            {Array.from({ length: 5 }, (_, row) => (
              <SkeletonRow key={row} row={row} />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function SkeletonRow({ row }: { row: number }) {
  return (
    <>
      <Bone className="h-4 w-10 self-start" />
      {Array.from({ length: 5 }, (_, column) => (
        <div key={column} className="h-24">
          {(row + column) % 3 !== 1 ? <Bone className="h-full" /> : null}
        </div>
      ))}
    </>
  )
}
