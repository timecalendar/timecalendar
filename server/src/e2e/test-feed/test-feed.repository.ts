import { Injectable } from "@nestjs/common"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { DataSource, In } from "typeorm"

@Injectable()
export class TestFeedRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * A calendar is fetched at most once every 30 minutes. Without this, the next
   * refresh would keep the previous version of the feed.
   */
  async makeDue(feedUrls: string[]): Promise<number> {
    const { affected } = await this.dataSource
      .getRepository(Calendar)
      .update({ url: In(feedUrls) }, { syncPlannedAt: new Date() })
    return affected ?? 0
  }
}
