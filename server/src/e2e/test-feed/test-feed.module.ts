import { Module } from "@nestjs/common"
import { TestFeedController } from "./test-feed.controller"
import { TestFeedRepository } from "./test-feed.repository"
import { TestFeedService } from "./test-feed.service"

@Module({
  controllers: [TestFeedController],
  providers: [TestFeedRepository, TestFeedService],
})
export class TestFeedModule {}

/**
 * Reads the environment itself: `config/constants` takes a missing NODE_ENV for
 * "development", and here a missing value must register nothing.
 */
export const testFeedModules = (
  environment = process.env.NODE_ENV,
): (typeof TestFeedModule)[] =>
  environment === "test" || environment === "development"
    ? [TestFeedModule]
    : []
