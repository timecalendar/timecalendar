import { Module } from "@nestjs/common"
import { ClientConfigurationController } from "modules/client-configuration/controllers/client-configuration.controller"

@Module({ controllers: [ClientConfigurationController] })
export class ClientConfigurationModule {}
