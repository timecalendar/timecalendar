import { ApiProperty } from "@nestjs/swagger"
import { IsString, Validate } from "class-validator"
import {
  IsSchoolGroupTree,
  SchoolGroupItem,
} from "modules/school-group/models/school-group-item"
import { School } from "modules/school/models/school.entity"
import {
  Column,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
} from "typeorm"

@Entity()
export class SchoolGroup {
  @PrimaryGeneratedColumn("uuid")
  id: string

  @OneToOne(() => School)
  @JoinColumn()
  school: School

  @Column("json")
  @ApiProperty({ type: () => SchoolGroupItem, isArray: true })
  @Validate(IsSchoolGroupTree)
  groups: SchoolGroupItem[]

  @Column("text")
  @IsString()
  icalUrl: string
}
