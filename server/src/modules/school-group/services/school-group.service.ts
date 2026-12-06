import { Injectable } from "@nestjs/common"
import { FindSchoolGroupsRepDto } from "modules/school-group/models/find-school-groups-rep.dto"
import { GetSchoolGroupsIcalUrlRepDto } from "modules/school-group/models/get-school-groups-ical-url-rep.dto"
import { GetSchoolGroupsIcalUrlDto } from "modules/school-group/models/get-school-groups-ical-url.dto"
import { SchoolGroup } from "modules/school-group/models/school-group.entity"
import { SetSchoolGroupDto } from "modules/school-group/models/set-school-group.dto"
import { SchoolGroupRepository } from "modules/school-group/repositories/school-group.repository"
import { gzipFastAsync } from "modules/shared/http/accept-encoding"

export type SerializedSchoolGroupsResponse = {
  jsonBuffer: Buffer
  gzipBuffer?: Buffer
}

@Injectable()
export class SchoolGroupService {
  private readonly serializedCache = new WeakMap<
    SchoolGroup,
    SerializedSchoolGroupsResponse
  >()

  constructor(private readonly schoolGroupRepository: SchoolGroupRepository) {}

  async findSchoolGroups(schoolId: string): Promise<FindSchoolGroupsRepDto> {
    const schoolGroup = await this.schoolGroupRepository.findOne(schoolId)
    return { groups: schoolGroup.groups }
  }

  async findSchoolGroupsSerialized(
    schoolId: string,
    wantsGzip = false,
  ): Promise<SerializedSchoolGroupsResponse> {
    const schoolGroup = await this.schoolGroupRepository.findOne(schoolId)
    let cached = this.serializedCache.get(schoolGroup)
    if (!cached) {
      cached = {
        jsonBuffer: Buffer.from(
          JSON.stringify({ groups: schoolGroup.groups }),
          "utf8",
        ),
      }
      this.serializedCache.set(schoolGroup, cached)
    }
    if (wantsGzip && !cached.gzipBuffer) {
      cached.gzipBuffer = await gzipFastAsync(cached.jsonBuffer)
    }
    return cached
  }

  async setSchoolGroups(schoolId: string, payload: SetSchoolGroupDto) {
    await this.schoolGroupRepository.save(schoolId, payload)
  }

  async getSchoolGroupsIcalUrl(
    schoolId: string,
    payload: GetSchoolGroupsIcalUrlDto,
  ): Promise<GetSchoolGroupsIcalUrlRepDto> {
    const icalUrl = await this.schoolGroupRepository.findIcalUrl(schoolId)
    const url = `${icalUrl}&resources=${payload.groups.join(
      ",",
    )}&calType=ical&firstDate=2000-01-01&lastDate=2038-01-01`

    return { url }
  }
}
