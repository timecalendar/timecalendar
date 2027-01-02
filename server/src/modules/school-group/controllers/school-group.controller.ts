import { Public } from "@lyrolab/nest-shared/auth"
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common"
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from "@nestjs/swagger"
import { Request, Response } from "express"
import { FindSchoolGroupsRepDto } from "modules/school-group/models/find-school-groups-rep.dto"
import { GetSchoolGroupsIcalUrlRepDto } from "modules/school-group/models/get-school-groups-ical-url-rep.dto"
import { GetSchoolGroupsIcalUrlDto } from "modules/school-group/models/get-school-groups-ical-url.dto"
import { SetSchoolGroupDto } from "modules/school-group/models/set-school-group.dto"
import { SchoolGroupService } from "modules/school-group/services/school-group.service"
import { AuthGuard } from "modules/shared/guards/auth.guard"
import {
  ContentEncoding,
  pickEncoding,
} from "modules/shared/http/accept-encoding"

@Controller("schools/:schoolId/school-group")
@ApiTags("Schools")
export class SchoolGroupController {
  constructor(private readonly service: SchoolGroupService) {}

  @ApiOperation({ summary: "Find school groups" })
  @ApiParam({ name: "schoolId", description: "The school id", type: "string" })
  @Get()
  @Public()
  async findSchoolGroups(
    @Param("schoolId", new ParseUUIDPipe()) schoolId: string,
    @Req() request?: Request,
    @Res({ passthrough: true }) response?: Response,
  ): Promise<FindSchoolGroupsRepDto> {
    if (
      response &&
      typeof response.setHeader === "function" &&
      typeof response.end === "function" &&
      typeof this.service.findSchoolGroupsSerialized === "function"
    ) {
      const encoding = pickEncoding(request?.headers?.["accept-encoding"])
      const serialized = await this.service.findSchoolGroupsSerialized(
        schoolId,
        encoding,
      )
      let body = serialized.jsonBuffer
      let actualEncoding: ContentEncoding = "identity"
      if (encoding === "br" && serialized.brotliBuffer) {
        body = serialized.brotliBuffer
        actualEncoding = "br"
      } else if (encoding === "gzip" && serialized.gzipBuffer) {
        body = serialized.gzipBuffer
        actualEncoding = "gzip"
      }
      response.setHeader("Content-Type", "application/json; charset=utf-8")
      if (typeof response.vary === "function") {
        response.vary("Accept-Encoding")
      } else {
        response.setHeader("Vary", "Accept-Encoding")
      }
      if (actualEncoding !== "identity") {
        response.setHeader("Content-Encoding", actualEncoding)
      }
      response.setHeader("Content-Length", body.byteLength)
      response.status(200).end(body)
      return undefined as unknown as FindSchoolGroupsRepDto
    }
    return this.service.findSchoolGroups(schoolId)
  }

  @ApiOperation({ summary: "Set school groups" })
  @ApiParam({ name: "schoolId", description: "The school id", type: "string" })
  @Put()
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  async setSchoolGroups(
    @Param("schoolId", new ParseUUIDPipe()) schoolId: string,
    @Body() payload: SetSchoolGroupDto,
  ) {
    return this.service.setSchoolGroups(schoolId, payload)
  }

  @ApiOperation({ summary: "Get school groups ICal URL" })
  @ApiParam({ name: "schoolId", description: "The school id", type: "string" })
  @Post("ical")
  @Public()
  async getSchoolGroupsIcalUrl(
    @Param("schoolId", new ParseUUIDPipe()) schoolId: string,
    @Body() payload: GetSchoolGroupsIcalUrlDto,
  ): Promise<GetSchoolGroupsIcalUrlRepDto> {
    return this.service.getSchoolGroupsIcalUrl(schoolId, payload)
  }
}
