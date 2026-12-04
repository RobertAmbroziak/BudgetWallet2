import { ApiError } from "../lib/api";
import { errorMessage } from "../lib/errors";
import type { AccountDto } from "../lib/types";

/** All messages of a failed call: the server's validation list when there is one. */
export function errorList(err: unknown): string[] {
  if (err instanceof ApiError && err.errors.length > 0) return err.errors;
  return [errorMessage(err)];
}

/**
 * Options for an account select: active accounts, plus any account the record already uses (even when
 * it is inactive), so an existing record never silently changes its account.
 */
export function accountOptions(accounts: AccountDto[], ...usedIds: Array<number | null | undefined>): AccountDto[] {
  return accounts.filter((a) => a.isActive || usedIds.includes(a.id));
}

/** Select value -> id. The empty option is "" and means no account. */
export function toId(value: string): number | null {
  if (value === "") return null;
  const id = Number(value);
  return Number.isInteger(id) ? id : null;
}
