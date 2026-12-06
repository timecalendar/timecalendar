import { Injectable } from "@nestjs/common"
import { CalendarEvent } from "modules/calendar/models/calendar-event.model"
import { slugify } from "modules/shared/utils/slugify"
import { CalendarSubjectRepository } from "modules/subject/repositories/calendar-subject.repository"
import { randomColor } from "modules/subject/utils/random-color"

@Injectable()
export class SubjectService {
  constructor(private readonly repository: CalendarSubjectRepository) {}

  async syncEventSubjects(calendarId: string, events: CalendarEvent[]) {
    const subjects = await this.repository.findSubjects(calendarId)
    const initialLength = subjects.length

    const existingSlugs = new Set<string>()
    for (let i = 0; i < subjects.length; i++) {
      existingSlugs.add(slugify(subjects[i].name))
    }

    const seenTitles = new Set<string>()
    for (let i = 0; i < events.length; i++) {
      const title = events[i].title
      if (seenTitles.has(title)) continue
      seenTitles.add(title)

      const slug = slugify(title)
      if (!existingSlugs.has(slug)) {
        existingSlugs.add(slug)
        subjects.push({
          name: slug,
          color: `#${randomColor()}`,
        })
      }
    }

    if (initialLength !== subjects.length) {
      await this.repository.updateSubjects(calendarId, subjects)
    }
  }
}
