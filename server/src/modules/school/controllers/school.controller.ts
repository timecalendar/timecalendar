import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from "@nestjs/common"
import { ApiOperation, ApiParam, ApiTags } from "@nestjs/swagger"
import { Request, Response } from "express"
import {
  FindSchoolsRepDto,
  SchoolForList,
} from "modules/school/models/dto/find-schools-rep.dto"
import { SchoolForSeo } from "modules/school/models/dto/school-for-seo.dto"
import { SearchSchoolsDto } from "modules/school/models/dto/search-schools.dto"
import { SchoolService } from "modules/school/services/school.service"
import {
  ContentEncoding,
  pickEncoding,
} from "modules/shared/http/accept-encoding"

@Controller("schools")
@ApiTags("Schools")
export class SchoolController {
  constructor(private readonly service: SchoolService) {}

  @ApiOperation({ summary: "Find list of schools" })
  @Get()
  async findSchools(
    @Req() request?: Request,
    @Res({ passthrough: true }) response?: Response,
  ): Promise<FindSchoolsRepDto> {
    if (
      response &&
      typeof response.setHeader === "function" &&
      typeof response.end === "function" &&
      typeof this.service.findSchoolsSerialized === "function"
    ) {
      const encoding = pickEncoding(request?.headers?.["accept-encoding"])
      const serialized = await this.service.findSchoolsSerialized(encoding)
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
      return undefined as unknown as FindSchoolsRepDto
    }
    return this.service.findSchools()
  }

  @ApiOperation({ summary: "Find a school" })
  @ApiParam({ name: "schoolId", description: "The school id", type: "string" })
  @Get(":schoolId")
  async findSchool(
    @Param("schoolId", new ParseUUIDPipe()) schoolId: string,
  ): Promise<SchoolForList> {
    return this.service.findSchool(schoolId)
  }

  @ApiOperation({ summary: "Find a school by SEO URL" })
  @Post("search")
  async searchSchools(
    @Body() payload: SearchSchoolsDto,
  ): Promise<SchoolForSeo[]> {
    return this.service.searchSchools(payload)
  }
}
