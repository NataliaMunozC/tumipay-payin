import { FieldError } from '../data-access/api/models/field-error';

/** Code of a failure that the BFF did not describe, such as a lost connection. */
export const UNKNOWN_ERROR = 'UNKNOWN_ERROR';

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
