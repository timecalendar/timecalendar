import {
  fields,
  identity,
  InstalledVersion,
  maybe,
  neverFilled,
  oneOf,
} from "installed-versions/reads"

/**
 * The Flutter app, version 3.1.0. Its Dart client (`openapi/dart`) builds a
 * whole object from each answer and throws when one field that cannot be null is
 * missing, null or of another type, whether a screen shows that field or not.
 * So this is every field of its models, not only those on the screens.
 */
const assistant = fields({
  slug: "text",
  requireIntranetAccess: "yes or no",
  requireCalendarName: "yes or no",
  isNative: "yes or no",
})

const calendar = fields({
  id: identity("text"),
  token: "text",
  name: "text",
  schoolName: maybe("text"),
  schoolId: maybe("text"),
  lastUpdatedAt: "date",
  createdAt: "date",
})

const changedLesson = fields({
  uid: identity("text"),
  title: identity("text"),
  startsAt: identity("date"),
  endsAt: "date",
  location: maybe("text"),
})

const flutter310: InstalledVersion = {
  name: "flutter-3.1.0",
  routes: {
    "GET /schools": {
      answer: fields({
        schools: [
          fields({
            id: "text",
            code: "text",
            name: "text",
            seoUrl: maybe("text"),
            siteUrl: "text",
            imageUrl: "text",
            intranetUrl: maybe("text"),
            visible: "yes or no",
            assistant,
            fallbackAssistant: maybe(assistant),
            createdAt: "date",
            updatedAt: "date",
            deletedAt: neverFilled("date"),
          }),
        ],
      }),
    },
    "POST /calendars": { answer: fields({ token: "text" }) },
    "GET /calendars/by-token/{token}": { answer: calendar },
    "POST /calendars/sync": {
      answer: [
        fields({
          calendar,
          events: [
            fields({
              uid: identity("text"),
              title: identity("text"),
              // A type it does not know makes the whole answer unreadable.
              type: oneOf("cm", "td", "tp", "tp2", "project", "exam", "class"),
              color: "text",
              groupColor: "text",
              startsAt: identity("date"),
              endsAt: "date",
              exportedAt: "date",
              allDay: "yes or no",
              location: maybe("text"),
              description: maybe("text"),
              teachers: ["text"],
              tags: [fields({ name: "text", color: "text", icon: "text" })],
              fields: maybe(
                fields({
                  canceled: maybe("yes or no"),
                  shortDescription: maybe("text"),
                  subject: maybe("text"),
                  groupColor: maybe("text"),
                }),
              ),
            }),
          ],
        }),
      ],
    },
    "POST /calendar-logs/search": {
      answer: [
        fields({
          id: "text",
          calendarId: "text",
          calendarToken: "text",
          calendarName: "text",
          calendarChange: fields({
            oldItems: [changedLesson],
            newItems: [changedLesson],
            changedItems: [
              fields({ previousItem: changedLesson, newItem: changedLesson }),
            ],
          }),
          createdAt: "date",
          updatedAt: "date",
        }),
      ],
    },
    "POST /contact": {},
  },
}

export default flutter310
