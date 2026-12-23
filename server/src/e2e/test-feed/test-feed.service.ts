import { Injectable } from "@nestjs/common"
import {
  buildTestFeed,
  FIRST_TEST_FEED_STATE,
  selectTestFeedVersion,
  TestFeedState,
  TestFeedVersion,
} from "./test-feed"
import { TestFeedRepository } from "./test-feed.repository"

/** Many times more than testers at work at once. */
export const MAX_CHANGED_FEEDS = 100

@Injectable()
export class TestFeedService {
  /** Only the feeds that left the first version, oldest choice first. */
  private readonly states = new Map<string, TestFeedState>()

  constructor(private readonly repository: TestFeedRepository) {}

  build(name: string): string {
    return buildTestFeed(this.stateOf(name))
  }

  /** Returns how many calendars import this feed. */
  select(
    name: string,
    version: TestFeedVersion,
    feedUrls: string[],
  ): Promise<number> {
    const state = selectTestFeedVersion(this.stateOf(name), version)
    this.states.delete(name)
    if (state !== FIRST_TEST_FEED_STATE) {
      this.states.set(name, state)
      const [oldest] = this.states.keys()
      if (this.states.size > MAX_CHANGED_FEEDS) this.states.delete(oldest)
    }
    return this.repository.makeDue(feedUrls)
  }

  private stateOf(name: string): TestFeedState {
    return this.states.get(name) ?? FIRST_TEST_FEED_STATE
  }
}
