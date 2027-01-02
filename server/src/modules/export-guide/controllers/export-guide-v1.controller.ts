import { Public } from "@lyrolab/nest-shared/auth"
import { Controller, Get, Headers, Query, Res } from "@nestjs/common"
import {
  ApiBadRequestResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger"
import { Response } from "express"
import {
  ExportGuideCatalogueV1Dto,
  ExportGuideErrorDto,
} from "modules/export-guide/models/dto/export-guide.dto"
import { ExportGuideQueryDto } from "modules/export-guide/models/dto/export-guide-query.dto"
import { ExportGuideService } from "modules/export-guide/services/export-guide.service"
import { acceptsGzip } from "modules/shared/http/accept-encoding"

@Controller("v1/export-guides")
@Public()
@ApiTags("Export Guides")
export class ExportGuideV1Controller {
  constructor(private readonly service: ExportGuideService) {}

  @Get()
  @ApiOperation({ summary: "Get an active or retained export-guide catalogue" })
  @ApiHeader({ name: "If-None-Match", required: false })
  @ApiOkResponse({
    type: ExportGuideCatalogueV1Dto,
    headers: {
      ETag: {
        description: "Strong validator for the exact representation",
        schema: { type: "string" },
      },
      "Content-Language": { schema: { type: "string", enum: ["fr", "en"] } },
    },
  })
  @ApiResponse({
    status: 304,
    description: "The exact strong validator matched; response has no body",
    headers: {
      ETag: { schema: { type: "string" } },
      "Content-Language": { schema: { type: "string", enum: ["fr", "en"] } },
    },
  })
  @ApiBadRequestResponse({ type: ExportGuideErrorDto })
  @ApiNotFoundResponse({ type: ExportGuideErrorDto })
  @ApiServiceUnavailableResponse({ type: ExportGuideErrorDto })
  findCatalogue(
    @Query() query: ExportGuideQueryDto,
    @Headers("if-none-match") ifNoneMatch: string | undefined,
    @Headers("accept-encoding") acceptEncoding: string | undefined,
    @Res() response: Response,
  ): void {
    const representation = this.service.get(
      query.locale,
      query.clientSchema,
      query.catalogueVersion,
    )
    const wantsGzip = acceptsGzip(acceptEncoding)
    const etag = wantsGzip ? representation.gzipEtag : representation.etag
    response.setHeader("ETag", etag)
    response.setHeader("Content-Language", representation.locale)
    if (typeof response.vary === "function") {
      response.vary("Accept-Encoding")
    } else {
      response.setHeader("Vary", "Accept-Encoding")
    }
    if (
      ifNoneMatch
        ?.split(",")
        .map((value) => value.trim())
        .includes(etag)
    ) {
      response.status(304).end()
      return
    }
    const body = wantsGzip
      ? representation.gzipBuffer
      : representation.bodyBuffer
    if (response.locals) {
      response.locals.skipCompression = true
    }
    response.setHeader("Content-Type", "application/json; charset=utf-8")
    if (wantsGzip) {
      response.setHeader("Content-Encoding", "gzip")
    }
    response.setHeader("Content-Length", body.byteLength)
    response.status(200).end(body)
  }
}
