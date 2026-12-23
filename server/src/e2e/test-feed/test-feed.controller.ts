import {
  BadRequestException,
  Controller,
  Get,
  Header,
  Param,
  ParseEnumPipe,
  PipeTransform,
  Put,
} from "@nestjs/common"
import { ApiExcludeController } from "@nestjs/swagger"
import { TEST_FEED_VERSIONS, TestFeedVersion } from "./test-feed"
import { TestFeedService } from "./test-feed.service"

export const TEST_FEED_PATH = "__e2e/ical/feeds"

class FeedNamePipe implements PipeTransform<string, string> {
  transform(name: string): string {
    if (/^[a-z0-9-]{1,40}$/.test(name)) return name
    throw new BadRequestException(
      "A feed name has 1 to 40 characters: a-z, 0-9 and -",
    )
  }
}

/** A school file whose version a tester chooses. See README.md. */
@ApiExcludeController()
@Controller(TEST_FEED_PATH)
export class TestFeedController {
  constructor(private readonly service: TestFeedService) {}

  @Get(":name.ics")
  @Header("Content-Type", "text/calendar; charset=utf-8")
  getFeed(@Param("name", FeedNamePipe) name: string): string {
    return this.service.build(name)
  }

  @Put(":name/version/:version")
  async selectVersion(
    @Param("name", FeedNamePipe) name: string,
    @Param("version", new ParseEnumPipe(TEST_FEED_VERSIONS))
    version: TestFeedVersion,
  ) {
    const calendarsToRefresh = await this.service.select(
      name,
      version,
      `/${TEST_FEED_PATH}/${name}.ics`,
    )
    return { name, version, calendarsToRefresh }
  }
}
