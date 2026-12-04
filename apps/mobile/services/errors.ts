import { BackupError, NotFoundError, ValidationError } from '@savora/finance-db';

/** A message safe to show the user. Unexpected errors get a generic message (no internals). */
export function userMessage(error: unknown): string {
  if (
    error instanceof ValidationError ||
    error instanceof NotFoundError ||
    error instanceof BackupError
  ) {
    return error.message;
  }
  return 'Something went wrong. Your data was not changed.';
}
