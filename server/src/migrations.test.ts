import { assertUniqueMigrationTimestamps } from "@lyrolab/nest-shared/database"
import { dataSourceOptions } from "data-source"

describe("migrations", () => {
  it("have timestamps of their own", async () => {
    await expect(
      assertUniqueMigrationTimestamps(dataSourceOptions.migrations as string[]),
    ).resolves.toBeUndefined()
  })
})
