import { ZodError } from 'zod';

/** A user-correctable problem with input, safe to show in the UI (contains no stored data). */
export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends Error {
  constructor(entity: string) {
    super(`${entity} not found`);
    this.name = 'NotFoundError';
  }
}

/** Converts schema failures into a readable `ValidationError`; rethrows anything else. */
export function toValidationError(error: unknown): never {
  if (error instanceof ZodError) {
    const issue = error.issues[0];
    const field = issue?.path.join('.') ?? 'value';
    throw new ValidationError(issue ? `${field}: ${issue.message}` : 'Invalid input');
  }
  throw error;
}

export function parseOrThrow<T>(parse: () => T): T {
  try {
    return parse();
  } catch (error) {
    return toValidationError(error);
  }
}
