import { Injectable } from "@nestjs/common"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { DataSource, Like } from "typeorm"

@Injectable()
export class TestFeedRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * A calendar is fetched at most once every 30 minutes. Without this, the next
   * refresh would keep the previous version of the feed.
   */
  async makeDue(feedPath: string): Promise<number> {
    const { affected } = await this.dataSource
      .getRepository(Calendar)
      .update({ url: Like(`%${feedPath}`) }, { syncPlannedAt: new Date() })
    return affected ?? 0
  }
}
