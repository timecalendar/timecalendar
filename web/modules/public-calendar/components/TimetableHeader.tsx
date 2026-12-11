"use client"

import {
  ChevronLeft,
  ChevronRight,
  Download,
  GraduationCap,
  Link2,
} from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import {
  formatUpdatedAt,
  formatWeekRange,
} from "@/modules/public-calendar/helpers/format.ts"
import type { PublicCalendar } from "@/modules/public-calendar/helpers/types.ts"

type Props = {
  calendar: PublicCalendar
  weekStart: Date
  isCurrentWeek: boolean
  onPreviousWeek: () => void
  onToday: () => void
  onNextWeek: () => void
  onDownload: () => void
  onCopyLink: () => void
}

const pillButton =
  "inline-flex h-9 items-center justify-center gap-1 rounded-full border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 transition hover:border-brand/40 hover:bg-brand/5 hover:text-brand-dark focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none disabled:opacity-50"

export function TimetableHeader({
  calendar,
  weekStart,
  isCurrentWeek,
  onPreviousWeek,
  onToday,
  onNextWeek,
  onDownload,
  onCopyLink,
}: Props) {
  return (
    <header className="sticky top-0 z-30 border-b border-black/5 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 md:px-6 md:py-4">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="shrink-0 rounded-xl focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
            aria-label="TimeCalendar — accueil"
          >
            <Image
              src="/assets/images/logo.png"
              alt=""
              width={36}
              height={36}
              className="size-9 rounded-xl"
            />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-semibold text-gray-900 md:text-lg">
              {calendar.name}
            </h1>
            <div className="mt-0.5 flex min-w-0 items-center gap-2">
              {calendar.schoolName ? (
                <span className="inline-flex min-w-0 items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand-dark">
                  <GraduationCap className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{calendar.schoolName}</span>
                </span>
              ) : null}
              {calendar.lastUpdatedAt ? (
                <span className="hidden truncate text-xs text-gray-500 sm:inline">
                  Mis à jour le {formatUpdatedAt(calendar.lastUpdatedAt)}
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onCopyLink}
              className={`${pillButton} size-10 px-0 md:size-auto md:h-10 md:px-4`}
              aria-label="Copier le lien"
            >
              <Link2 className="size-4" aria-hidden />
              <span className="hidden md:inline">Copier le lien</span>
            </button>
            <button
              type="button"
              onClick={onDownload}
              className="inline-flex size-10 items-center justify-center gap-2 rounded-full bg-brand-dark text-sm font-medium text-white shadow-sm transition hover:bg-brand-darker focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:outline-none md:size-auto md:h-10 md:px-4"
              aria-label="Télécharger le fichier .ics"
            >
              <Download className="size-4" aria-hidden />
              <span className="hidden md:inline">Télécharger .ics</span>
            </button>
          </div>
        </div>

        <nav
          className="flex items-center gap-2"
          aria-label="Navigation entre les semaines"
        >
          <button
            type="button"
            onClick={onPreviousWeek}
            className={pillButton}
            aria-label="Semaine précédente"
          >
            <ChevronLeft className="size-4" aria-hidden />
            <span className="hidden sm:inline">Semaine préc.</span>
          </button>
          <button
            type="button"
            onClick={onToday}
            disabled={isCurrentWeek}
            className={`${pillButton} ${isCurrentWeek ? "" : "border-brand/40 text-brand-dark"}`}
          >
            Aujourd’hui
          </button>
          <button
            type="button"
            onClick={onNextWeek}
            className={pillButton}
            aria-label="Semaine suivante"
          >
            <span className="hidden sm:inline">Semaine suiv.</span>
            <ChevronRight className="size-4" aria-hidden />
          </button>
          <p
            className="ml-auto truncate text-sm font-medium text-gray-700 tabular-nums"
            aria-live="polite"
          >
            {formatWeekRange(weekStart)}
          </p>
        </nav>
      </div>
    </header>
  )
}
