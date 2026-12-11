import { Injectable } from "@nestjs/common"
import meter from "config/observability/meter"
import type {
  FeedbackDeliveryStage,
  FeedbackProviderLabel,
} from "modules/contact/providers/feedback-provider"

type ContactMetricAttributes =
  | { provider: FeedbackProviderLabel; result: "success"; stage: "complete" }
  | {
      provider: FeedbackProviderLabel
      result: "error"
      stage: FeedbackDeliveryStage
    }

@Injectable()
export class ContactMetricsService {
  private readonly counter = meter.createCounter("contact_submissions_total", {
    // All three labels are closed unions (three providers, two results, seven
    // stages) with no submitted content, user identity, session identifier,
    // or vendor payload.
    description: "Count of contact submission outcomes by delivery stage",
    unit: "{submissions}",
  })

  add(attributes: ContactMetricAttributes) {
    this.counter.add(1, attributes)
  }
}
