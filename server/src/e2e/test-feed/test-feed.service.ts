import { Injectable } from "@nestjs/common"
import {
  buildTestFeed,
  FIRST_TEST_FEED_STATE,
  selectTestFeedVersion,
  TestFeedState,
  TestFeedVersion,
} from "./test-feed"
import { TestFeedRepository } from "./test-feed.repository"

@Injectable()
export class TestFeedService {
  private readonly states = new Map<string, TestFeedState>()

  constructor(private readonly repository: TestFeedRepository) {}

  build(name: string): string {
    return buildTestFeed(this.stateOf(name))
  }

  /** Returns how many calendars import this feed. */
  select(
    name: string,
    version: TestFeedVersion,
    feedPath: string,
  ): Promise<number> {
    this.states.set(name, selectTestFeedVersion(this.stateOf(name), version))
    return this.repository.makeDue(feedPath)
  }

  private stateOf(name: string): TestFeedState {
    return this.states.get(name) ?? FIRST_TEST_FEED_STATE
  }
}
