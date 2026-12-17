/** An ISO 8601 calendar date, "YYYY-MM-DD". */
export type IsoDate = string;

/** An ISO 8601 timestamp, e.g. "2026-12-07T10:15:00.000Z". */
export type IsoDateTime = string;

/** Fields every stored record has. Set by the repository, never by clients. */
export interface BaseRecord {
  id: string;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

/** Body of a create request: the record without its system fields. */
export type NewRecord<T extends BaseRecord> = Omit<T, keyof BaseRecord>;

/**
 * Body of an update (PATCH) request: any subset of fields.
 * Sending `null` for an optional field clears it.
 */
export type RecordChanges<T extends BaseRecord> = {
  [K in keyof NewRecord<T>]?: NewRecord<T>[K] | null;
};
