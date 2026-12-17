import { BadRequestException } from '@nestjs/common';

const NON_NEGATIVE_MONEY_REGEX = /^\d+(?:\.\d{1,2})?$/;
const SIGNED_MONEY_REGEX = /^-?\d+(?:\.\d{1,2})?$/;
const PERCENTAGE_REGEX = /^\d+(?:\.\d{1,2})?$/;

// Max NUMERIC(14,2) is 999,999,999,999.99 -> 99,999,999,999,999 paise
const MAX_PAISE = 99_999_999_999_999;

/**
 * Strictly parses a non-negative decimal money string (up to 2 decimal places)
 * directly into integer minor units (paise/cents) without any floating-point math.
 */
export function parseMoneyToPaise(
  value: string | number,
  fieldName = 'amount',
): number {
  if (value === null || value === undefined) {
    throw new BadRequestException(`${fieldName} is required`);
  }

  const raw = typeof value === 'number' ? value.toString() : String(value).trim();
  if (!NON_NEGATIVE_MONEY_REGEX.test(raw)) {
    throw new BadRequestException(
      `${fieldName} must be a valid non-negative monetary amount with at most 2 decimal places`,
    );
  }

  const [wholePart, fracPart = ''] = raw.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');

  const wholeBig = BigInt(wholePart);
  const fracBig = BigInt(paddedFrac);
  const totalBig = wholeBig * 100n + fracBig;

  if (totalBig > BigInt(MAX_PAISE)) {
    throw new BadRequestException(`${fieldName} exceeds maximum allowed value`);
  }

  return Number(totalBig);
}

/**
 * Parses a strictly positive decimal money string (> 0.00) into integer minor units.
 */
export function parsePositiveMoneyToPaise(
  value: string,
  fieldName = 'amount',
): number {
  if (typeof value !== 'string') {
    throw new BadRequestException(`${fieldName} must be a decimal string`);
  }
  const paise = parseMoneyToPaise(value, fieldName);
  if (paise <= 0) {
    throw new BadRequestException(`${fieldName} must be greater than 0`);
  }
  return paise;
}

/**
 * Parses a signed DB numeric string into integer minor units without float math.
 */
export function parseSignedMoneyToPaise(value: string | number): number {
  const raw = typeof value === 'number' ? value.toString() : String(value).trim();
  if (!SIGNED_MONEY_REGEX.test(raw)) {
    throw new BadRequestException(`Invalid signed monetary value: ${raw}`);
  }
  const isNegative = raw.startsWith('-');
  const unsigned = isNegative ? raw.slice(1) : raw;
  const paise = parseMoneyToPaise(unsigned);
  return isNegative ? -paise : paise;
}

/**
 * Formats integer minor units (paise) into a fixed 2-decimal string (e.g. "300.00", "-33.34").
 */
export function formatPaiseToMoney(paise: number): string {
  if (!Number.isSafeInteger(paise)) {
    throw new Error(`Expected safe integer paise, received: ${paise}`);
  }
  const isNegative = paise < 0;
  const absBig = BigInt(Math.abs(paise));
  const whole = absBig / 100n;
  const rem = absBig % 100n;
  const formatted = `${whole.toString()}.${rem.toString().padStart(2, '0')}`;
  return isNegative ? `-${formatted}` : formatted;
}

/**
 * Parses a percentage (0 to 100, up to 2 decimal places) into integer basis points (0..10000)
 * without floating-point multiplication errors.
 */
export function parsePercentageToBps(
  percentage: number | string,
  fieldName = 'percentage',
): number {
  if (percentage === null || percentage === undefined) {
    throw new BadRequestException(`${fieldName} is required`);
  }
  const raw = String(percentage).trim();
  if (!PERCENTAGE_REGEX.test(raw)) {
    throw new BadRequestException(
      `${fieldName} must be between 0 and 100 with at most 2 decimal places`,
    );
  }
  const [wholePart, fracPart = ''] = raw.split('.');
  const bps = Number(wholePart) * 100 + Number(fracPart.padEnd(2, '0'));
  if (bps < 0 || bps > 10000) {
    throw new BadRequestException(`${fieldName} must be between 0 and 100`);
  }
  return bps;
}

/**
 * Formats basis points (e.g. 3334) to a decimal string ("33.34") for DB storage.
 */
export function formatBpsToPercentageString(bps: number): string {
  return formatPaiseToMoney(bps);
}
