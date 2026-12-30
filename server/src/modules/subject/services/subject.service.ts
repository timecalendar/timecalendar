import { Injectable } from "@nestjs/common"
import { CalendarEvent } from "modules/calendar/models/calendar-event.model"
import { slugify } from "modules/shared/utils/slugify"
import { EventSubject } from "modules/subject/models/event-subject.model"
import { CalendarSubjectRepository } from "modules/subject/repositories/calendar-subject.repository"
import { randomColor } from "modules/subject/utils/random-color"

/** Computes initial unique subject entries for a brand-new calendar. */
export function buildInitialSubjects(
  events: readonly CalendarEvent[],
): EventSubject[] {
  const subjects: EventSubject[] = []
  const seenTitles = new Set<string>()
  const seenSlugs = new Set<string>()
  for (let i = 0; i < events.length; i++) {
    const { title } = events[i]
    if (seenTitles.has(title)) continue
    seenTitles.add(title)

    const slug = slugify(title)
    if (seenSlugs.has(slug)) continue
    seenSlugs.add(slug)
    subjects.push({ name: slug, color: `#${randomColor()}` })
  }
  return subjects
}

@Injectable()
export class SubjectService {
  constructor(private readonly repository: CalendarSubjectRepository) {}

  async syncEventSubjects(calendarId: string, events: CalendarEvent[]) {
    const subjects = await this.repository.findSubjects(calendarId)
    const initialLength = subjects.length

    const colorBySlug = new Map<string, string>()
    for (let i = 0; i < subjects.length; i++) {
      colorBySlug.set(slugify(subjects[i].name), subjects[i].color)
    }

    /** The color of each new subject, when its old title had one. */
    const added = new Map<string, string | undefined>()
    const seenTitles = new Set<string>()
    for (let i = 0; i < events.length; i++) {
      const { title, source } = events[i]
      const key = source ? `${title}\n${source.title}` : title
      if (seenTitles.has(key)) continue
      seenTitles.add(key)

      const slug = slugify(title)
      if (colorBySlug.has(slug) || added.get(slug)) continue
      added.set(slug, source && colorBySlug.get(slugify(source.title)))
    }
    for (const [name, color] of added) {
      subjects.push({ name, color: color ?? `#${randomColor()}` })
    }

    if (initialLength !== subjects.length) {
      await this.repository.updateSubjects(calendarId, subjects)
    }
  }
}
