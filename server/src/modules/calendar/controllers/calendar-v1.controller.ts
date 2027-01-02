import { Public } from "@lyrolab/nest-shared/auth"
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from "@nestjs/common"
import {
  ApiBadRequestResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger"
import { CalendarForPublic } from "modules/calendar/models/dto/calendar-for-public.dto"
import { DeleteCalendarDto } from "modules/calendar/models/dto/delete-calendar.dto"
import { UpdateCalendarDto } from "modules/calendar/models/dto/update-calendar.dto"
import { CalendarService } from "modules/calendar/services/calendar.service"

/**
 * A path-level `/v1` prefix on its own controller rather than
 * `app.enableVersioning()`: versioning is global in Nest and would apply a
 * default version to every controller, and Flutter release builds in the field
 * call the unversioned calendar read, create and sync paths.
 *
 * The token stays in the path: the dominant, pre-existing
 * `GET /calendars/by-token/:token` already exposes it to the same access logs,
 * proxies, and browser history, so moving one mutation off the URL while that
 * read is unchanged reduces real exposure by approximately nothing and splits
 * one calendar surface across two conventions. `CalendarLogV1Controller` takes
 * tokens in a POST body instead — correctly, as a greenfield surface with no
 * legacy caller. Unifying the two is the deferred API-wide `/v1` migration:
 * both routes move together, or neither does.
 */
@Controller("v1/calendars")
@Public()
@ApiTags("Calendars")
export class CalendarV1Controller {
  constructor(private readonly calendarService: CalendarService) {}

  @Patch(":token")
  @ApiOperation({
    summary: "Rename a calendar",
    description:
      "Possession of the calendar token is the only authorization: there is no owner, the rename is visible to every holder of that token, and the last write wins.",
  })
  @ApiParam({
    name: "token",
    description: "The calendar token",
    type: "string",
  })
  @ApiOkResponse({ type: CalendarForPublic })
  @ApiBadRequestResponse({
    description: "The name is missing, not a string, or too long once trimmed",
  })
  @ApiNotFoundResponse({ description: "No calendar matches this token" })
  renameCalendar(
    @Param("token") token: string,
    @Body() body: UpdateCalendarDto,
  ) {
    return this.calendarService.renameCalendar(token, body.name)
  }

  @Post("delete")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: "Accept that a device removed a calendar",
    description:
      "Changes nothing on the server: other devices may hold the same calendar, and the server cannot know them. A calendar nobody opens is deleted after a year. The route stays because installed apps keep their request until it is accepted. The answer never says whether the token exists.",
  })
  @ApiNoContentResponse({ description: "Request accepted, known token or not" })
  @ApiBadRequestResponse({
    description: "The token is missing or not a non-empty string",
  })
  // The body is still validated: a wrong one keeps its 400.
  // oxlint-disable-next-line no-unused-vars
  deleteCalendar(@Body() _body: DeleteCalendarDto): void {}
}
