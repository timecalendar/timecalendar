import { IsArray, IsString } from "class-validator"

export class GetSchoolGroupsIcalUrlDto {
  @IsArray()
  @IsString({ each: true })
  groups: string[]
}
