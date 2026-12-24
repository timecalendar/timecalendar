import { Module } from "@nestjs/common"
import { TypeOrmModule } from "@nestjs/typeorm"
import { ClientConfigurationController } from "modules/client-configuration/controllers/client-configuration.controller"
import { ClientVersionLimit } from "modules/client-configuration/models/client-version-limit.entity"
import { ClientVersionLimitRepository } from "modules/client-configuration/repositories/client-version-limit.repository"
import { AccountSwitches } from "modules/client-configuration/services/account-switches.service"
import { FeatureFlagModule } from "modules/feature-flag/feature-flag.module"

@Module({
  imports: [FeatureFlagModule, TypeOrmModule.forFeature([ClientVersionLimit])],
  controllers: [ClientConfigurationController],
  providers: [AccountSwitches, ClientVersionLimitRepository],
  exports: [AccountSwitches],
})
export class ClientConfigurationModule {}
