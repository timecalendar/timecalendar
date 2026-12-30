import { Injectable } from "@nestjs/common"
import {
  CalendarEventHelper,
  DEFAULT_COLOR,
} from "modules/calendar/helpers/calendar-event.helper"
import { titleWithStatus } from "modules/calendar/helpers/title-with-status"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { CalendarEventForPublic } from "modules/calendar/models/dto/calendar-event-for-public.dto"
import { CalendarForPublic } from "modules/calendar/models/dto/calendar-for-public.dto"
import { CalendarWithContent } from "modules/calendar/models/dto/calendar-with-content.dto"
import { slugify } from "modules/shared/utils/slugify"
import { EventSubject } from "modules/subject/models/event-subject.model"

type WithContentForPublicParams = {
  calendar: Calendar
  subjects: EventSubject[]
}

@Injectable()
export class CalendarHelper {
  constructor(private readonly calendarEventHelper: CalendarEventHelper) {}

  /** The answer of the old route, which only the Flutter app still uses. */
  withContentForPublic({
    calendar,
    subjects,
  }: WithContentForPublicParams): CalendarWithContent {
    const colorBySubjects = new Map<string, string>()
    for (let i = 0; i < subjects.length; i++) {
      colorBySubjects.set(subjects[i].name, subjects[i].color)
    }

    const colorByTitle = new Map<string, string>()
    const rawEvents = calendar.content.events
    const contentExportedAt = calendar.content.exportedAt
    const len = rawEvents.length
    const publicEvents = new Array<CalendarEventForPublic>(len)

    for (let i = 0; i < len; i++) {
      const event = rawEvents[i]
      let color = colorByTitle.get(event.title)
      if (color === undefined) {
        color = colorBySubjects.get(slugify(event.title)) || DEFAULT_COLOR
        colorByTitle.set(event.title, color)
      }
      publicEvents[i] = {
        uid: event.uid,
        title: titleWithStatus(event),
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        location: event.location,
        allDay: event.allDay,
        description: event.description,
        teachers: event.teachers,
        tags: event.tags,
        type: event.type,
        fields: event.fields,
        exportedAt: contentExportedAt ?? event.exportedAt,
        color,
        groupColor: DEFAULT_COLOR,
      }
    }

    return {
      calendar: this.forPublic(calendar),
      events: publicEvents,
    }
  }

  forPublic(calendar: Calendar): CalendarForPublic {
    return {
      id: calendar.id,
      token: calendar.token,
      name: calendar.name,
      schoolName: calendar.school?.name || calendar.schoolName,
      schoolId: calendar.schoolId,
      lastUpdatedAt: calendar.lastUpdatedAt,
      createdAt: calendar.createdAt,
    }
  }
}
