import type { Schema } from '../../../common/validation/schema';
import type { AiToolSpec } from '../providers/ai-provider';

/** One input of a tool. Text unless `values` (a choice) or `amount` (whole rupees or a whole number). */
export interface ToolField {
  description: string;
  values?: readonly string[];
  amount?: true;
  required?: true;
  /** Longest text accepted. Default 100. */
  maxLength?: number;
}

/** JSON Schema for the model: every field listed, optional ones as null, nothing extra (what strict mode needs). */
export function parametersOf(fields: Record<string, ToolField>): AiToolSpec['parameters'] {
  return {
    type: 'object',
    properties: Object.fromEntries(
      Object.entries(fields).map(([name, f]) => {
        const type = f.amount ? 'integer' : 'string';
        return [
          name,
          {
            type: f.required ? type : [type, 'null'],
            description: f.description,
            ...(f.values ? { enum: f.required ? [...f.values] : [...f.values, null] } : {}),
          },
        ];
      }),
    ),
    required: Object.keys(fields),
    additionalProperties: false,
  };
}

/** The same fields as a server-side check: what the model sends is never trusted. */
export function schemaOf<T>(fields: Record<string, ToolField>): Schema<T> {
  return Object.fromEntries(
    Object.entries(fields).map(([name, f]) => {
      const rule = f.amount ? { type: 'number', integer: true, min: 0 } : f.values ? { type: 'enum', values: f.values } : { type: 'string', maxLength: f.maxLength ?? 100 };
      return [name, { ...rule, optional: !f.required }];
    }),
  ) as unknown as Schema<T>;
}
