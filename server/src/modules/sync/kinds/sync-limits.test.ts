import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"
import { SYNC_RULES } from "modules/sync/kinds/sync-rules"
import { requireClientCore } from "test-utils/client-core"

type KindOfClientCore = {
  fields: string[]
  required: string[]
  deletable: boolean
  offeredBack: string[]
}

const { ACCOUNT_LIMITS } = requireClientCore<{ ACCOUNT_LIMITS: object }>(
  "src/limits/index.ts",
)
const { KINDS } = requireClientCore<{
  KINDS: Record<string, KindOfClientCore>
}>("src/sync/contract/index.ts")

describe("the server and client-core", () => {
  it("have the same limits", () => {
    expect(SYNC_LIMITS).toEqual(ACCOUNT_LIMITS)
  })

  // A kind that is not here is refused whole. `calendar` has its own ticket.
  it("know the same kinds, except the calendars", () => {
    expect([...SYNC_RULES.keys(), "calendar"].sort()).toEqual(
      Object.keys(KINDS).sort(),
    )
  })

  it.each([...SYNC_RULES])("have the same rules for %s", (name, rules) => {
    const { fields, required, deletable, offeredBack } = KINDS[name]
    expect({
      fields: Object.keys(rules.fields).sort(),
      deletable: rules.kind.deletable,
      offeredBack: [...(rules.offeredBack ?? [])].sort(),
      required: [...rules.kind.requiredAtCreation].sort(),
    }).toEqual({
      fields: [...fields].sort(),
      deletable,
      offeredBack: [...offeredBack].sort(),
      required: [...required].sort(),
    })
  })
})
