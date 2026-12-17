import type { FieldError } from '@erp/shared-types';
import { ValidationException } from './validation.exception';

/**
 * A small, dependency-free request validator.
 *
 * A schema lists every field a request body may contain, with its rule. The
 * `Schema<T>` type is checked against the shared model, so a missing field,
 * a wrong rule type or a wrong `optional` flag is a compile error.
 *
 * Validation:
 * - rejects bodies that are not JSON objects, and any field not in the schema;
 * - trims strings, treats "" and null as "no value";
 * - in "create" mode requires every non-optional field;
 * - in "update" mode accepts any subset (at least one field); null clears an optional field;
 * - lists (type 'list') are arrays of trimmed, unique texts; an empty list counts as no value;
 * - normalises formats (email lower-cased, phone digits only, VIN upper-cased); checks dates and HH:MM times;
 * - collects every error, then throws a ValidationException (HTTP 400).
 */

export type StringFormat = 'email' | 'phone' | 'date' | 'time' | 'vin';

interface BaseRule {
  /** Name used in messages. Defaults to the field name in sentence case. */
  label?: string;
}

export interface StringRule extends BaseRule {
  type: 'string';
  minLength?: number;
  maxLength?: number;
  format?: StringFormat;
}

export interface EnumRule<V extends string = string> extends BaseRule {
  type: 'enum';
  values: readonly V[];
}

export interface NumberRule extends BaseRule {
  type: 'number';
  min?: number;
  max?: number;
  integer?: boolean;
}

export interface BooleanRule extends BaseRule {
  type: 'boolean';
}

/** A list of short texts (e.g. colours): each trimmed and non-empty, no duplicates (case ignored). */
export interface ListRule extends BaseRule {
  type: 'list';
  minItems?: number;
  maxItems?: number;
  /** Maximum length of each item. */
  maxLength?: number;
}

export type FieldRule = StringRule | EnumRule | NumberRule | BooleanRule | ListRule;

type RuleFor<V> = [NonNullable<V>] extends [string[]]
  ? ListRule
  : [NonNullable<V>] extends [boolean]
  ? BooleanRule
  : [NonNullable<V>] extends [number]
    ? NumberRule
    : [NonNullable<V>] extends [string]
      ? StringRule | EnumRule<NonNullable<V>>
      : never;

type OptionalKeys<T> = { [K in keyof T]-?: object extends Pick<T, K> ? K : never }[keyof T];

/** One rule per field of T. Optional fields of T must be marked `optional: true`. */
export type Schema<T> = {
  [K in keyof T]-?: RuleFor<T[K]> & (K extends OptionalKeys<T> ? { optional: true } : { optional?: false });
};

export type ValidationMode = 'create' | 'update';

const DEFAULT_MAX_LENGTH = 200;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INDIAN_MOBILE = /^[6-9]\d{9}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const VIN = /^[A-HJ-NPR-Z0-9]{17}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validate<T>(schema: Schema<T>, input: unknown, mode: 'create'): T;
export function validate<T>(schema: Schema<T>, input: unknown, mode: 'update'): Partial<T>;
export function validate<T>(schema: Schema<T>, input: unknown, mode: ValidationMode): T | Partial<T> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw ValidationException.forField('body', 'The request body must be a JSON object');
  }

  const body = input as Record<string, unknown>;
  const rules = schema as Record<string, FieldRule & { optional?: boolean }>;
  const errors: FieldError[] = [];
  const output: Record<string, unknown> = {};

  for (const key of Object.keys(body)) {
    if (!(key in rules)) errors.push({ field: key, message: `"${key}" is not an allowed field` });
  }

  for (const [field, rule] of Object.entries(rules)) {
    const label = rule.label ?? humanise(field);
    const present = Object.prototype.hasOwnProperty.call(body, field);
    let value = body[field];
    if (typeof value === 'string') value = value.trim();
    const empty = value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);

    if (empty) {
      if (mode === 'create' && !rule.optional) {
        errors.push({ field, message: `${label} is required` });
      } else if (mode === 'update' && present) {
        if (rule.optional) output[field] = undefined; // clears the field
        else errors.push({ field, message: `${label} cannot be empty` });
      }
      continue;
    }

    const result = checkValue(rule, value, label);
    if ('error' in result) errors.push({ field, message: result.error });
    else output[field] = result.value;
  }

  if (mode === 'update' && errors.length === 0 && Object.keys(output).length === 0) {
    errors.push({ field: 'body', message: 'Provide at least one field to update' });
  }
  if (errors.length > 0) throw new ValidationException(errors);
  return output as T | Partial<T>;
}

type CheckResult = { value: unknown } | { error: string };

function checkValue(rule: FieldRule, value: unknown, label: string): CheckResult {
  switch (rule.type) {
    case 'string':
      return checkString(rule, value, label);
    case 'enum':
      if (typeof value !== 'string' || !rule.values.includes(value)) {
        return { error: `${label} must be one of: ${rule.values.join(', ')}` };
      }
      return { value };
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return { error: `${label} must be a number` };
      if (rule.integer && !Number.isInteger(value)) return { error: `${label} must be a whole number` };
      if (rule.min !== undefined && value < rule.min) return { error: `${label} must be at least ${rule.min}` };
      if (rule.max !== undefined && value > rule.max) return { error: `${label} must be at most ${rule.max}` };
      return { value };
    }
    case 'boolean':
      return typeof value === 'boolean' ? { value } : { error: `${label} must be true or false` };
    case 'list':
      return checkList(rule, value, label);
  }
}

function checkList(rule: ListRule, value: unknown, label: string): CheckResult {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    return { error: `${label} must be a list of text values` };
  }
  const items = (value as string[]).map((item) => item.trim());
  const max = rule.maxLength ?? 60;
  if (items.some((item) => item === '')) return { error: `${label} cannot contain empty values` };
  if (items.some((item) => item.length > max)) return { error: `Each of ${lowerFirst(label)} must be at most ${max} characters` };
  const seen = new Set(items.map((item) => item.toLowerCase()));
  if (seen.size !== items.length) return { error: `${label} cannot contain the same value twice` };
  if (rule.minItems !== undefined && items.length < rule.minItems) return { error: `${label} needs at least ${rule.minItems}` };
  if (rule.maxItems !== undefined && items.length > rule.maxItems) return { error: `${label} can have at most ${rule.maxItems}` };
  return { value: items };
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function checkString(rule: StringRule, value: unknown, label: string): CheckResult {
  if (typeof value !== 'string') return { error: `${label} must be text` };
  const max = rule.maxLength ?? DEFAULT_MAX_LENGTH;
  if (rule.minLength !== undefined && value.length < rule.minLength) {
    return { error: `${label} must be at least ${rule.minLength} characters` };
  }
  if (value.length > max) return { error: `${label} must be at most ${max} characters` };

  switch (rule.format) {
    case 'email': {
      const email = value.toLowerCase();
      return EMAIL.test(email) ? { value: email } : { error: `${label} must be a valid email address` };
    }
    case 'phone': {
      const digits = value.replace(/[\s-]/g, '').replace(/^(\+91|0)/, '');
      return INDIAN_MOBILE.test(digits) ? { value: digits } : { error: `${label} must be a 10-digit Indian mobile number` };
    }
    case 'date':
      return isValidDate(value) ? { value } : { error: `${label} must be a valid date (YYYY-MM-DD)` };
    case 'time':
      return TIME.test(value) ? { value } : { error: `${label} must be a time in 24-hour HH:MM format` };
    case 'vin': {
      const vin = value.toUpperCase();
      return VIN.test(vin) ? { value: vin } : { error: `${label} must be 17 letters or digits (no I, O or Q)` };
    }
    default:
      return { value };
  }
}

function isValidDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** "exShowroomPrice" → "Ex showroom price" */
function humanise(field: string): string {
  const words = field.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Validates query-string filters (?status=new&search=…). Every field of a query schema is optional,
 * unknown parameters are rejected, and values arrive as text.
 */
export function validateQuery<T>(schema: Schema<T>, query: unknown): T {
  return validate(schema, query ?? {}, 'create');
}
