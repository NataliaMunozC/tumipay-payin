import { FieldError } from '../data-access/api/models/field-error';

/** A failed request. Its message holds only the code: a URL may carry the payment link token. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly traceId: string,
    readonly fieldErrors: FieldError[] = [],
  ) {
    super(`Request failed: ${code}`);
    this.name = 'ApiError';
  }
}
