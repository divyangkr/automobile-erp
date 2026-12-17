import { Injectable, type PipeTransform } from '@nestjs/common';
import { validate, type Schema, type ValidationMode } from './schema';

/**
 * Validates a request body against a schema. Use per parameter:
 *
 *   @Post() create(@Body(new ValidationPipe(customerSchema, 'create')) body: NewRecord<Customer>)
 */
@Injectable()
export class ValidationPipe<T> implements PipeTransform<unknown, T | Partial<T>> {
  constructor(
    private readonly schema: Schema<T>,
    private readonly mode: ValidationMode,
  ) {}

  transform(value: unknown): T | Partial<T> {
    return this.mode === 'create' ? validate(this.schema, value, 'create') : validate(this.schema, value, 'update');
  }
}
