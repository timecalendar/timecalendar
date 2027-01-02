import { NestExpressApplication } from "@nestjs/platform-express"
import request from "lib/supertest"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { CalendarFailure } from "modules/calendar-sync/models/calendar-failure.entity"
import { ContactModule } from "modules/contact/contact.module"
import {
  FEEDBACK_PROVIDER_TOKEN,
  FeedbackDeliveryError,
  type FeedbackProvider,
} from "modules/contact/providers/feedback-provider"
import { CONTACT_UNAVAILABLE_MESSAGE } from "modules/contact/services/contact.service"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

class TestDeliveryError extends FeedbackDeliveryError {
  constructor() {
    super("response")
  }
}

describe("ContactController", () => {
  let app: NestExpressApplication
  const feedbackProvider: jest.Mocked<FeedbackProvider> = {
    name: "unconfigured",
    send: jest.fn(),
  }

  beforeAll(async () => {
    app = await createTestApp(
      { imports: [ContactModule] },
      {
        overrides: [
          {
            provide: FEEDBACK_PROVIDER_TOKEN,
            useValue: feedbackProvider,
          },
        ],
      },
    )
  })

  beforeEach(() => {
    jest.clearAllMocks()
    feedbackProvider.send.mockResolvedValue(undefined)
  })

  describe("POST /contact", () => {
    it("sends a message", async () => {
      const calendar = await calendarFactory().school().create()

      await request(app)
        .post("/contact")
        .send({
          message: "My message",
          email: "martin.matin@email.com",
          calendarIds: [calendar.id],
          schoolId: calendar.school?.id,
          gradeName: "My Grade",
          deviceInfo: "iPhone 14 Pro",
        })
        .expect(201)

      expect(feedbackProvider.send).toHaveBeenCalledWith({
        message: "My message",
        email: "martin.matin@email.com",
        name: "Martin Matin",
        data: {
          schoolId: calendar.school?.id,
          gradeName: "My Grade",
          deviceInfo: "iPhone 14 Pro",
          calendarIds: calendar.id,
        },
      })
    })

    it("forwards gradeName and calendarName as independent metadata", async () => {
      await request(app)
        .post("/contact")
        .send({
          message: "My message",
          email: "martin.matin@email.com",
          gradeName: "My Grade",
          calendarName: "My Calendar",
        })
        .expect(201)

      expect(feedbackProvider.send).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            gradeName: "My Grade",
            calendarName: "My Calendar",
          },
        }),
      )
    })

    it("forwards a legacy gradeName-only payload with no calendarName key", async () => {
      await request(app)
        .post("/contact")
        .send({
          message: "My message",
          email: "martin.matin@email.com",
          gradeName: "My Grade",
        })
        .expect(201)

      expect(feedbackProvider.send).toHaveBeenCalledWith(
        expect.objectContaining({ data: { gradeName: "My Grade" } }),
      )
    })

    it("keeps the link of a failed import in the database, under the reference it sends", async () => {
      const calendarUrl = "https://planning.example.fr/private.ics"
      await request(app)
        .post("/contact")
        .send({ message: "M", email: "martin.matin@email.com", calendarUrl })
        .expect(201)

      const [{ data }] = feedbackProvider.send.mock.calls[0]
      expect(data).toEqual({
        calendarSite: "planning.example.fr",
        linkReference: expect.any(String) as string,
      })
      expect(
        await app
          .get(DataSource)
          .getRepository(CalendarFailure)
          .findOneByOrFail({ id: data.linkReference }),
      ).toMatchObject({ url: calendarUrl })
    })

    it("keeps DTO validation failures at 400", async () => {
      await request(app).post("/contact").send({}).expect(400)

      expect(feedbackProvider.send).not.toHaveBeenCalled()
    })

    it("refuses a calendarIds that is not a list", async () => {
      await request(app)
        .post("/contact")
        .send({
          message: "My message",
          email: "martin.matin@email.com",
          calendarIds: "one-id",
        })
        .expect(400)

      expect(feedbackProvider.send).not.toHaveBeenCalled()
    })

    it("returns a static 503 when feedback delivery fails", async () => {
      feedbackProvider.send.mockRejectedValueOnce(new TestDeliveryError())

      const response = await request(app)
        .post("/contact")
        .send({
          message: "private submitted message",
          email: "private@example.fr",
        })
        .expect(503)

      expect(response.body).toEqual({
        statusCode: 503,
        message: CONTACT_UNAVAILABLE_MESSAGE,
        error: "Service Unavailable",
      })
      expect(JSON.stringify(response.body)).not.toMatch(
        /invalid_data|private|example\.fr|session/i,
      )
      expect(feedbackProvider.send).toHaveBeenCalledTimes(1)
    })
  })
})
