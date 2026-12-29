import { ERROR_CODE } from '../data-access/api/models/error-code-array';
import { FIELD_ERROR_CODE } from '../data-access/api/models/field-error-code-array';
import { errorMessage, fieldErrorMessage } from './error-messages';

const generic = 'Ocurrió un error inesperado. Intenta de nuevo.';

describe('error messages', () => {
  it('[10.2] every contract error code, field codes included, has a Spanish message', () => {
    for (const code of ERROR_CODE) {
      expect(errorMessage(code), code).toBeTruthy();
      // Only the internal error says no more than the generic message.
      if (code !== 'INTERNAL_ERROR') {
        expect(errorMessage(code), code).not.toBe(generic);
      }
      expect(errorMessage(code), code).not.toContain(code);
    }
    for (const code of FIELD_ERROR_CODE) {
      expect(fieldErrorMessage(code), code).toBeTruthy();
      expect(fieldErrorMessage(code), code).not.toBe(generic);
      expect(fieldErrorMessage(code), code).not.toContain(code);
    }
  });

  it('unknown codes use the generic message', () => {
    for (const code of ['SOMETHING_NEW', 'UNKNOWN_ERROR', 'toString']) {
      expect(errorMessage(code)).toBe(generic);
      expect(fieldErrorMessage(code)).toBe(generic);
    }
  });
});
