import { SplitType } from '@/types/api';

export const SUPPORTED_CURRENCIES = [
  { code: 'INR', symbol: '₹', label: 'INR (₹) — Indian Rupee' },
  { code: 'USD', symbol: '$', label: 'USD ($) — US Dollar' },
  { code: 'EUR', symbol: '€', label: 'EUR (€) — Euro' },
  { code: 'GBP', symbol: '£', label: 'GBP (£) — British Pound' },
  { code: 'AED', symbol: 'AED ', label: 'AED — UAE Dirham' },
  { code: 'SGD', symbol: 'S$', label: 'SGD (S$) — Singapore Dollar' },
] as const;

export function getCurrencySymbol(currency = 'INR'): string {
  const found = SUPPORTED_CURRENCIES.find((c) => c.code === currency.toUpperCase());
  return found ? found.symbol : `${currency.toUpperCase()} `;
}

/**
 * Strictly parses a decimal money string (e.g. "900.00", "-300.5", "100")
 * directly into integer minor units (paise/cents) WITHOUT floating-point math.
 */
export function parseMoneyToMinorUnits(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(trimmed)) {
    return null;
  }
  const isNegative = trimmed.startsWith('-');
  const unsigned = isNegative ? trimmed.slice(1) : trimmed;
  const [wholePart, fracPart = ''] = unsigned.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const minor = parseInt(wholePart, 10) * 100 + parseInt(paddedFrac, 10);
  if (!Number.isSafeInteger(minor)) return null;
  return isNegative ? -minor : minor;
}

/**
 * Formats integer minor units (e.g. 90000 -> "900.00", -3334 -> "-33.34").
 */
export function formatMinorUnitsToDecimal(minorUnits: number): string {
  const isNegative = minorUnits < 0;
  const abs = Math.abs(Math.trunc(minorUnits));
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${isNegative ? '-' : ''}${whole}.${frac}`;
}

/**
 * Normalizes user input string into canonical 2-decimal string (e.g. "900" -> "900.00").
 */
export function normalizeDecimalString(raw: string): string | null {
  const minor = parseMoneyToMinorUnits(raw);
  if (minor === null) return null;
  return formatMinorUnitsToDecimal(minor);
}

/**
 * Formats money string with currency symbol and locale grouping while preserving exact 2 decimals.
 */
export function formatCurrency(
  amount: string | number | null | undefined,
  currency = 'INR',
  options?: { showSign?: boolean },
): string {
  const minor = parseMoneyToMinorUnits(amount ?? '0.00') ?? 0;
  const isNegative = minor < 0;
  const isPositive = minor > 0;
  const absMinor = Math.abs(minor);
  const whole = Math.floor(absMinor / 100);
  const frac = String(absMinor % 100).padStart(2, '0');
  const locale = currency.toUpperCase() === 'INR' ? 'en-IN' : 'en-US';
  const formattedWhole = whole.toLocaleString(locale);
  const symbol = getCurrencySymbol(currency);
  const sign = isNegative ? '-' : options?.showSign && isPositive ? '+' : '';
  return `${sign}${symbol}${formattedWhole}.${frac}`;
}

/**
 * Parses a percentage string/number (up to 2 decimals, 0..100) into basis points (0..10000)
 * using integer string parsing only.
 */
export function parsePercentageToBps(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const [wholePart, fracPart = ''] = trimmed.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const bps = parseInt(wholePart, 10) * 100 + parseInt(paddedFrac, 10);
  if (bps < 0 || bps > 10000) return null;
  return bps;
}

export function formatBpsToPercentage(bps: number): string {
  const isNeg = bps < 0;
  const abs = Math.abs(Math.trunc(bps));
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${isNeg ? '-' : ''}${whole}.${frac}`;
}

export interface LiveParticipantInput {
  userId: string;
  exactAmount?: string;
  percentage?: string;
}

export interface LiveParticipantShare {
  userId: string;
  amountMinor: number;
  amountFormatted: string;
  percentageBps?: number;
  valid: boolean;
}

export interface LiveSplitPreview {
  totalMinor: number;
  isValidTotal: boolean;
  isBalanced: boolean;
  sharesByUserId: Record<string, LiveParticipantShare>;
  allocatedMinor: number;
  remainingMinor: number;
  allocatedBps: number;
  remainingBps: number;
  validationMessage: string | null;
}

function compareAsciiAsc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Client-side integer-paise split calculator matching API_CONTRACT.md Section 5 deterministically.
 */
export function calculateLiveSplitPreview(
  totalAmountRaw: string,
  splitType: SplitType,
  participants: LiveParticipantInput[],
  currency = 'INR',
): LiveSplitPreview {
  const totalMinor = parseMoneyToMinorUnits(totalAmountRaw);
  const isValidTotal = totalMinor !== null && totalMinor > 0;
  const sharesByUserId: Record<string, LiveParticipantShare> = {};

  if (participants.length === 0) {
    return {
      totalMinor: totalMinor ?? 0,
      isValidTotal,
      isBalanced: false,
      sharesByUserId,
      allocatedMinor: 0,
      remainingMinor: totalMinor ?? 0,
      allocatedBps: 0,
      remainingBps: 10000,
      validationMessage: 'Select at least one participant.',
    };
  }

  if (!isValidTotal || totalMinor === null) {
    for (const p of participants) {
      sharesByUserId[p.userId] = {
        userId: p.userId,
        amountMinor: 0,
        amountFormatted: '0.00',
        valid: false,
      };
    }
    return {
      totalMinor: 0,
      isValidTotal: false,
      isBalanced: false,
      sharesByUserId,
      allocatedMinor: 0,
      remainingMinor: 0,
      allocatedBps: 0,
      remainingBps: 10000,
      validationMessage: 'Enter a valid positive total amount (up to 2 decimal places).',
    };
  }

  if (splitType === 'EQUAL') {
    const sorted = [...participants].sort((a, b) => compareAsciiAsc(a.userId, b.userId));
    const n = sorted.length;
    const base = Math.floor(totalMinor / n);
    const rem = totalMinor % n;

    sorted.forEach((p, idx) => {
      const share = idx < rem ? base + 1 : base;
      sharesByUserId[p.userId] = {
        userId: p.userId,
        amountMinor: share,
        amountFormatted: formatMinorUnitsToDecimal(share),
        valid: true,
      };
    });

    return {
      totalMinor,
      isValidTotal: true,
      isBalanced: true,
      sharesByUserId,
      allocatedMinor: totalMinor,
      remainingMinor: 0,
      allocatedBps: 10000,
      remainingBps: 0,
      validationMessage: null,
    };
  }

  if (splitType === 'EXACT') {
    let allocatedMinor = 0;
    let allInputsValid = true;

    for (const p of participants) {
      const raw = (p.exactAmount ?? '').trim();
      const minor = parseMoneyToMinorUnits(raw);
      if (minor === null || minor < 0) {
        allInputsValid = false;
        sharesByUserId[p.userId] = {
          userId: p.userId,
          amountMinor: 0,
          amountFormatted: '0.00',
          valid: false,
        };
      } else {
        allocatedMinor += minor;
        sharesByUserId[p.userId] = {
          userId: p.userId,
          amountMinor: minor,
          amountFormatted: formatMinorUnitsToDecimal(minor),
          valid: true,
        };
      }
    }

    const remainingMinor = totalMinor - allocatedMinor;
    const isBalanced = allInputsValid && remainingMinor === 0;
    let validationMessage: string | null = null;

    if (!allInputsValid) {
      validationMessage = 'Every selected participant must have a valid amount (e.g. 250.00).';
    } else if (remainingMinor > 0) {
      validationMessage = `${formatCurrency(formatMinorUnitsToDecimal(remainingMinor), currency)} remaining to allocate.`;
    } else if (remainingMinor < 0) {
      validationMessage = `Over-allocated by ${formatCurrency(formatMinorUnitsToDecimal(Math.abs(remainingMinor)), currency)}.`;
    }

    return {
      totalMinor,
      isValidTotal: true,
      isBalanced,
      sharesByUserId,
      allocatedMinor,
      remainingMinor,
      allocatedBps: 0,
      remainingBps: 0,
      validationMessage,
    };
  }

  // PERCENTAGE split
  let allocatedBps = 0;
  let allInputsValid = true;
  const parsedList: Array<{ userId: string; bps: number; valid: boolean }> = [];

  for (const p of participants) {
    const raw = (p.percentage ?? '').trim();
    const bps = parsePercentageToBps(raw);
    if (bps === null) {
      allInputsValid = false;
      parsedList.push({ userId: p.userId, bps: 0, valid: false });
    } else {
      allocatedBps += bps;
      parsedList.push({ userId: p.userId, bps, valid: true });
    }
  }

  const remainingBps = 10000 - allocatedBps;
  const isBalanced = allInputsValid && remainingBps === 0;

  if (!isBalanced) {
    for (const item of parsedList) {
      const approxMinor = item.valid ? Math.floor((totalMinor * item.bps) / 10000) : 0;
      sharesByUserId[item.userId] = {
        userId: item.userId,
        amountMinor: approxMinor,
        amountFormatted: formatMinorUnitsToDecimal(approxMinor),
        percentageBps: item.bps,
        valid: item.valid,
      };
    }

    let validationMessage: string | null = null;
    if (!allInputsValid) {
      validationMessage = 'Enter a valid percentage (0 to 100, up to 2 decimals) for each participant.';
    } else if (remainingBps > 0) {
      validationMessage = `${formatBpsToPercentage(remainingBps)}% remaining to reach 100.00%.`;
    } else if (remainingBps < 0) {
      validationMessage = `Percentages exceed 100.00% by ${formatBpsToPercentage(Math.abs(remainingBps))}%.`;
    }

    const allocatedApprox = Object.values(sharesByUserId).reduce((acc, s) => acc + s.amountMinor, 0);

    return {
      totalMinor,
      isValidTotal: true,
      isBalanced: false,
      sharesByUserId,
      allocatedMinor: allocatedApprox,
      remainingMinor: totalMinor - allocatedApprox,
      allocatedBps,
      remainingBps,
      validationMessage,
    };
  }

  // Exact deterministic remainder distribution by largest fractional remainder, tie-break sorted userId ASC
  const calcItems = parsedList.map((item) => {
    const product = totalMinor * item.bps;
    const floorMinor = Math.floor(product / 10000);
    const remainderNumerator = product % 10000;
    return {
      userId: item.userId,
      bps: item.bps,
      floorMinor,
      remainderNumerator,
    };
  });

  const sumFloor = calcItems.reduce((acc, i) => acc + i.floorMinor, 0);
  const leftoverPaise = totalMinor - sumFloor;

  const ranked = [...calcItems].sort((a, b) => {
    if (b.remainderNumerator !== a.remainderNumerator) {
      return b.remainderNumerator - a.remainderNumerator;
    }
    return compareAsciiAsc(a.userId, b.userId);
  });

  const bonusSet = new Set(ranked.slice(0, leftoverPaise).map((r) => r.userId));

  for (const item of calcItems) {
    const finalMinor = item.floorMinor + (bonusSet.has(item.userId) ? 1 : 0);
    sharesByUserId[item.userId] = {
      userId: item.userId,
      amountMinor: finalMinor,
      amountFormatted: formatMinorUnitsToDecimal(finalMinor),
      percentageBps: item.bps,
      valid: true,
    };
  }

  return {
    totalMinor,
    isValidTotal: true,
    isBalanced: true,
    sharesByUserId,
    allocatedMinor: totalMinor,
    remainingMinor: 0,
    allocatedBps: 10000,
    remainingBps: 0,
    validationMessage: null,
  };
}
