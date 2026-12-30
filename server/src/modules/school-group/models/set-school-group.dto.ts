import { SetMetadata } from "@nestjs/common"
import { PickType } from "@nestjs/swagger"
import { SchoolGroup } from "modules/school-group/models/school-group.entity"
import { SKIP_DEEP_TRANSFORM } from "modules/shared/pipes/custom-validation.pipe"

@SetMetadata(SKIP_DEEP_TRANSFORM, true)
export class SetSchoolGroupDto extends PickType(SchoolGroup, [
  "groups",
  "icalUrl",
] as const) {}
