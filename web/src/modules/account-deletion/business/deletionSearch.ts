import { SIGN_IN_NOTICES, type SignInNotice } from "@/lib/session/returnPath"

const NOTICE_SET: ReadonlySet<unknown> = new Set(SIGN_IN_NOTICES)

/** Why a sign-in came back without a session, from the address. */
export const deletionSearch = (
  search: Record<string, unknown>,
): { notice?: SignInNotice } => ({
  notice: NOTICE_SET.has(search.notice)
    ? (search.notice as SignInNotice)
    : undefined,
})
