import { z } from 'zod';

/** Opaque entity identifier. UUIDs are generated on-device; no server assigns IDs. */
export const IdSchema = z.uuid();
export type Id = z.infer<typeof IdSchema>;

/** ISO 4217 alphabetic currency code, e.g. `USD`. */
export const CurrencyCodeSchema = z
  .string()
  .regex(/^[A-Z]{3}$/, 'Currency must be a 3-letter ISO 4217 code');
export type CurrencyCode = z.infer<typeof CurrencyCodeSchema>;

/**
 * A monetary amount in integer minor units (e.g. cents for USD).
 * Money is never represented as a floating-point major-unit value. See ADR 0003.
 */
export const MinorUnitsSchema = z.int();
export type MinorUnits = z.infer<typeof MinorUnitsSchema>;

export const NonNegativeMinorUnitsSchema = z.int().nonnegative();
export const PositiveMinorUnitsSchema = z.int().positive();

/** Calendar date without a time zone, `YYYY-MM-DD`. */
export const IsoDateSchema = z.iso.date();
export type IsoDate = z.infer<typeof IsoDateSchema>;

/** Calendar month, `YYYY-MM`. */
export const IsoMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must use the YYYY-MM format');
export type IsoMonth = z.infer<typeof IsoMonthSchema>;

/** Instant in time, ISO 8601 with an explicit offset or `Z`. */
export const IsoDateTimeSchema = z.iso.datetime({ offset: true });
export type IsoDateTime = z.infer<typeof IsoDateTimeSchema>;
