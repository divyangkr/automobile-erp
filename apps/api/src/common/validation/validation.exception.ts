import { BadRequestException, ConflictException } from '@nestjs/common';
import type { FieldError } from '@erp/shared-types';

/**
 * 400 response listing each invalid field. The global exception filter copies
 * `details` into the ApiErrorResponse so the web app can show errors next to form fields.
 */
export class ValidationException extends BadRequestException {
  constructor(readonly details: FieldError[]) {
    super({ message: details.map((d) => d.message).join('; '), details });
  }

  static forField(field: string, message: string): ValidationException {
    return new ValidationException([{ field, message }]);
  }
}

/** 409 for a value that clashes with an existing record, e.g. a duplicate phone. Names the field so forms can show it there. */
export class FieldConflictException extends ConflictException {
  constructor(field: string, message: string) {
    super({ message, details: [{ field, message }] });
  }
}
