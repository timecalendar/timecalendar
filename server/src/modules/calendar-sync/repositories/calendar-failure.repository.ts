import { Injectable } from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import { CalendarFailure } from "modules/calendar-sync/models/calendar-failure.entity"
import { isLoginCode } from "modules/shared/http/login-code"
import { Repository } from "typeorm"

@Injectable()
export class CalendarFailureRepository {
  constructor(
    @InjectRepository(CalendarFailure)
    private readonly repository: Repository<CalendarFailure>,
  ) {}

  /** Keeps nothing of a code that opens an account, and then returns null. */
  async create(url: string, error: string) {
    if (isLoginCode(url) || isLoginCode(error)) return null
    return this.repository.save({ url, error })
  }
}
