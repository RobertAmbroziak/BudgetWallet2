import { ApiError } from "./api";
import { tr } from "../i18n";

export function errorCode(err: unknown): string {
  return err instanceof ApiError ? err.code : "unknown";
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  return tr("Coś poszło nie tak. Spróbuj ponownie za chwilę.", "Something went wrong. Please try again in a moment.");
}
