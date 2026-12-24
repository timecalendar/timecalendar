import { createHmac } from "node:crypto"
import {
  GetObjectCommand,
  paginateListObjectsV2,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3"
import { Inject, Injectable } from "@nestjs/common"
import {
  DELETION_SETTINGS,
  type DeletionSettings,
  type RecordSettings,
} from "modules/account/deletion/deletion-settings"
import { OutsideError } from "modules/account/deletion/outside/outside-error"
import type { Login } from "modules/account/login-lock"
import { toErrorType } from "modules/shared/utils/to-error-type"
import { z } from "zod"

const TIMEOUT_MS = 10_000
const FOLDER = "deletions/"

/**
 * The proof that an account was deleted. It lives in a bucket of its
 * own, outside the database and apart from the backups, so a restored copy can be told.
 */
export interface DeletionRecord {
  account: string
  closedAt: Date
  /**
   * The keyed hash of the login. Null when it was already forgotten here: the
   * storage came back more than a day after the login was erased.
   */
  person: string | null
}

@Injectable()
export class DeletionRecords {
  private readonly settings: RecordSettings | null
  private readonly client: S3Client | null

  constructor(@Inject(DELETION_SETTINGS) { records }: DeletionSettings) {
    this.settings = records
    this.client =
      records &&
      new S3Client({
        endpoint: records.endpoint,
        region: records.region,
        credentials: {
          accessKeyId: records.accessKeyId,
          secretAccessKey: records.secretAccessKey,
        },
        forcePathStyle: true,
        maxAttempts: 2,
        // Not every storage that speaks S3 knows the newer checksums.
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
      })
  }

  get isConfigured(): boolean {
    return this.client !== null
  }

  hash({ issuer, subject }: Login): string {
    return createHmac("sha256", this.require().settings.hashKey)
      .update(`${issuer}\n${subject}`)
      .digest("hex")
  }

  /** Writing the same record again changes nothing. */
  async write(
    { account, closedAt, person }: DeletionRecord,
    timeoutMs = TIMEOUT_MS,
  ): Promise<void> {
    const { client, settings } = this.require()
    await reachStorage(() =>
      client.send(
        new PutObjectCommand({
          Bucket: settings.bucket,
          Key: `${settings.prefix}${FOLDER}${account}.json`,
          ContentType: "application/json",
          Body: JSON.stringify({
            version: 1,
            account,
            closedAt: closedAt.toISOString(),
            person,
          }),
        }),
        { abortSignal: AbortSignal.timeout(timeoutMs) },
      ),
    )
  }

  /** Stops at the first record it cannot read: a replay must miss none. */
  async readAll(): Promise<DeletionRecord[]> {
    const { client, settings } = this.require()
    const records: DeletionRecord[] = []
    await reachStorage(async () => {
      const pages = paginateListObjectsV2(
        { client },
        { Bucket: settings.bucket, Prefix: `${settings.prefix}${FOLDER}` },
      )
      for await (const { Contents = [] } of pages)
        for (const { Key } of Contents) {
          const { Body } = await client.send(
            new GetObjectCommand({ Bucket: settings.bucket, Key }),
            { abortSignal: AbortSignal.timeout(TIMEOUT_MS) },
          )
          records.push(readRecord(await Body?.transformToString()))
        }
    })
    return records
  }

  private require() {
    if (!this.client || !this.settings)
      throw new OutsideError("The storage of the records is not configured")
    return { client: this.client, settings: this.settings }
  }
}

const RECORD = z.object({
  version: z.literal(1),
  account: z.guid(),
  closedAt: z.iso.datetime(),
  person: z.string().nullable(),
})

const readRecord = (text = ""): DeletionRecord => {
  try {
    const { account, closedAt, person } = RECORD.parse(JSON.parse(text))
    return { account, closedAt: new Date(closedAt), person }
  } catch {
    throw new OutsideError("A deletion record cannot be read")
  }
}

const reachStorage = async <T>(work: () => Promise<T>): Promise<T> => {
  try {
    return await work()
  } catch (error) {
    if (error instanceof OutsideError) throw error
    // The message can hold the name of the object, which is the account.
    throw new OutsideError(
      `The storage of the records failed: ${toErrorType(error)}`,
    )
  }
}
