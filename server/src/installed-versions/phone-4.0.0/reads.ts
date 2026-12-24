import {
  fields,
  identity,
  InstalledVersion,
  maybe,
  neverFilled,
  oneOf,
} from "installed-versions/reads"

/**
 * The phone app (`mobile/`), version 4.0.0. It reads field by field, so this
 * holds only the fields its code uses.
 */
const changedLesson = fields({
  uid: identity("text"),
  title: identity("text"),
  startsAt: identity("date"),
  endsAt: "date",
  location: maybe("text"),
})

const guideImage = fields({
  url: "text",
  mimeType: oneOf("image/png", "image/jpeg", "image/webp"),
  byteSize: "whole number",
  width: "whole number",
  height: "whole number",
  altText: "text",
  caption: neverFilled("text"),
})

const GUIDES = "GET /v1/export-guides"
const LONGEST_GUIDES = 512 * 1024

const isJson = (text: string) => {
  try {
    JSON.parse(text)
    return true
  } catch {
    return false
  }
}

const phone400: InstalledVersion = {
  name: "phone-4.0.0",
  // `parseBody` of `mobile/src/api/mutator.ts`, for every route.
  refuses: (route, { status, headers, text }) => {
    const isSuccess = status >= 200 && status < 300
    if (isSuccess && /\btext\/html\b/i.test(headers["content-type"] ?? ""))
      return `the answer is HTML (header Content-Type): ${text.slice(0, 80)}`
    if (text === "") return undefined
    if (route === GUIDES && Buffer.byteLength(text) > LONGEST_GUIDES)
      return `the body is longer than ${LONGEST_GUIDES} bytes`
    if ((isSuccess || route === GUIDES) && !isJson(text))
      return `the body is neither empty nor JSON: ${text.slice(0, 80)}`
    return undefined
  },
  routes: {
    "GET /schools": {
      answer: fields({
        schools: [
          fields({
            id: "text",
            name: "text",
            code: "text",
            imageUrl: "text",
            imageUrlDark: maybe("text"),
            intranetUrl: maybe("text"),
            exportGuide: fields({
              providerSlug: "text",
              requireProgramme: "yes or no",
              requireConnect: "yes or no",
              catalogueVersion: "text",
            }),
          }),
        ],
      }),
    },
    "GET /schools/{schoolId}/school-group": {
      // Groups hold groups. The invented school has two levels.
      answer: fields({
        groups: [
          fields({
            text: "text",
            value: "text",
            children: [
              fields({
                text: "text",
                value: "text",
                children: [neverFilled("text")],
              }),
            ],
          }),
        ],
      }),
    },
    [GUIDES]: {
      exactStatus: true,
      headers: { etag: "strong", "content-language": "same" },
      answer: fields({
        schemaVersion: oneOf(1),
        catalogueVersion: "text",
        locale: oneOf("fr", "en"),
        providers: [
          fields({
            slug: "text",
            label: "text",
            kind: oneOf("pages"),
            selectable: "yes or no",
            compatibility: fields({
              minClientSchema: "whole number",
              maxClientSchema: "whole number",
            }),
            thumbnail: neverFilled(guideImage),
            pages: [
              fields({
                title: "text",
                description: "text",
                image: maybe(guideImage),
              }),
            ],
          }),
        ],
      }),
    },
    "POST /calendars": { answer: fields({ token: "text" }) },
    "GET /calendars/by-token/{token}": {
      answer: fields({
        id: identity("text"),
        token: "text",
        name: "text",
        schoolName: maybe("text"),
        schoolId: maybe("text"),
        lastUpdatedAt: "date",
        createdAt: "date",
      }),
    },
    "PATCH /v1/calendars/{token}": { answer: fields({ name: "text" }) },
    "POST /v1/calendars/delete": {},
    "POST /calendars/sync": {
      answer: [
        fields({
          calendar: fields({ id: identity("text"), name: "text" }),
          events: [
            fields({
              uid: identity("text"),
              title: identity("text"),
              // Kept as it comes: a new type does not break this version.
              type: "text",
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
    "POST /v1/calendar-logs/search": {
      answer: fields({
        asOf: "date",
        nextCursor: maybe("text"),
        unreadCount: maybe("whole number"),
        items: [
          fields({
            id: "text",
            calendarId: "text",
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
      }),
    },
    "POST /contact": {},
    "PUT /notification-subscription": {},
    "POST /notification-subscription/unsubscribe": {},
    "POST /v1/migration-reports": {},
  },
}

export default phone400
