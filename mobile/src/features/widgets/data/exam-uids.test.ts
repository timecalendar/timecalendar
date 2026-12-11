import { syncedRow } from "@/test-support/search-fixtures"

import { examUidsOf } from "./exam-uids"

// The widget badge used to read only the server type, so a "Partiel" the
// school never typed had a countdown in the Tasks hub and a reminder, but no
// badge on the home screen. It now runs the canonical detector.
describe("examUidsOf", () => {
  it("badges the server type, an exam title and an exam tag alike", () => {
    const uids = examUidsOf([
      syncedRow({ uid: "typed", type: "exam", title: "Réseaux" }),
      syncedRow({ uid: "titled", title: "Partiel de droit" }),
      syncedRow({
        uid: "tagged",
        title: "Réseaux",
        tags: '[{"name":"DS1","color":"#000000"}]',
      }),
      syncedRow({ uid: "course", title: "Contrôle de gestion" }),
    ])
    expect([...uids].sort()).toEqual(["tagged", "titled", "typed"])
  })

  it("keeps the type of a row whose tags are corrupt JSON", () => {
    const uids = examUidsOf([
      syncedRow({ uid: "typed", type: "exam", tags: "{not json" }),
      syncedRow({ uid: "plain", tags: "{not json" }),
    ])
    expect([...uids]).toEqual(["typed"])
  })
})
