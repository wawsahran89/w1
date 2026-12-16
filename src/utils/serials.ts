import type { MovementRecord, OverlapConflict } from '../types/models.ts';

export interface ParsedSerialParts {
  raw: string;
  prefix: string;
  digits: string;
  suffix: string;
  numericValue: number;
}

export interface SerialRangeEvaluation {
  canAutoCalculate: boolean;
  quantity: number | null;
  isNumericRange: boolean;
  rangeStart: number;
  rangeEnd: number;
  serialPrefix: string;
  notice: string;
}

/**
 * Extracts the trailing numeric block from a serial string while preserving prefixes,
 * suffixes, symbols, and leading zeros.
 */
export function parseSerialParts(serial: string): ParsedSerialParts | null {
  const trimmed = serial.trim();
  if (!trimmed) return null;

  const match = trimmed.match(/^([\s\S]*\D)?(\d+)([^0-9]*)$/);
  if (!match) {
    return null;
  }

  const prefix = match[1] ?? '';
  const digits = match[2];
  const suffix = match[3] ?? '';
  const numericValue = Number.parseInt(digits, 10);

  if (!Number.isSafeInteger(numericValue) || numericValue < 0) {
    return null;
  }

  return {
    raw: trimmed,
    prefix,
    digits,
    suffix,
    numericValue,
  };
}

/**
 * Computes quantity from first & last serial strings when their pattern matches.
 * Otherwise signals that manual quantity input is required.
 */
export function evaluateSerialRange(
  firstSerialRaw: string,
  lastSerialRaw: string,
): SerialRangeEvaluation {
  const firstSerial = firstSerialRaw.trim();
  const lastSerial = lastSerialRaw.trim();

  if (!firstSerial || !lastSerial) {
    return {
      canAutoCalculate: false,
      quantity: null,
      isNumericRange: false,
      rangeStart: 0,
      rangeEnd: 0,
      serialPrefix: '',
      notice: '',
    };
  }

  if (firstSerial === lastSerial) {
    const parsed = parseSerialParts(firstSerial);
    return {
      canAutoCalculate: true,
      quantity: 1,
      isNumericRange: Boolean(parsed),
      rangeStart: parsed ? parsed.numericValue : 0,
      rangeEnd: parsed ? parsed.numericValue : 0,
      serialPrefix: parsed ? `${parsed.prefix}|${parsed.suffix}` : '',
      notice: '',
    };
  }

  const firstParts = parseSerialParts(firstSerial);
  const lastParts = parseSerialParts(lastSerial);

  if (!firstParts || !lastParts) {
    return {
      canAutoCalculate: false,
      quantity: null,
      isNumericRange: false,
      rangeStart: 0,
      rangeEnd: 0,
      serialPrefix: '',
      notice: 'يتعذّر حساب الكمية تلقائياً لعدم وجود نطاق رقمي — يرجى إدخال الكمية يدوياً.',
    };
  }

  if (firstParts.prefix !== lastParts.prefix || firstParts.suffix !== lastParts.suffix) {
    return {
      canAutoCalculate: false,
      quantity: null,
      isNumericRange: false,
      rangeStart: 0,
      rangeEnd: 0,
      serialPrefix: '',
      notice: 'اختلاف في البادئة أو اللاحقة بين أول وآخر رقم — يرجى إدخال الكمية يدوياً.',
    };
  }

  if (lastParts.numericValue < firstParts.numericValue) {
    return {
      canAutoCalculate: false,
      quantity: null,
      isNumericRange: false,
      rangeStart: 0,
      rangeEnd: 0,
      serialPrefix: '',
      notice: 'آخر رقم تسلسلي أصغر من أول رقم — يرجى التحقق أو إدخال الكمية يدوياً.',
    };
  }

  const diff = lastParts.numericValue - firstParts.numericValue + 1;
  if (diff > 10000000) {
    return {
      canAutoCalculate: false,
      quantity: null,
      isNumericRange: false,
      rangeStart: 0,
      rangeEnd: 0,
      serialPrefix: '',
      notice: 'النطاق التسلسلي كبير جداً للحساب التلقائي — يرجى التحقق وإدخال الكمية يدوياً.',
    };
  }

  return {
    canAutoCalculate: true,
    quantity: diff,
    isNumericRange: true,
    rangeStart: firstParts.numericValue,
    rangeEnd: lastParts.numericValue,
    serialPrefix: `${firstParts.prefix}|${firstParts.suffix}`,
    notice: '',
  };
}

/**
 * Detects overlaps between candidate receiving lines and existing receipt movements
 * (and between lines in the same voucher).
 */
export function detectReceiptOverlaps(
  lines: Array<{
    key: string;
    formTypeId: string;
    formTypeName: string;
    firstSerial: string;
    lastSerial: string;
  }>,
  existingMovements: MovementRecord[],
  excludeVoucherId?: string,
): OverlapConflict[] {
  const conflicts: OverlapConflict[] = [];
  const receiptMovements = existingMovements.filter(
    (m) => m.voucherType === 'receipt' && (!excludeVoucherId || m.voucherId !== excludeVoucherId),
  );

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const firstTrimmed = line.firstSerial.trim();
    const lastTrimmed = line.lastSerial.trim();
    if (!line.formTypeId || !firstTrimmed || !lastTrimmed) continue;

    const candidateEval = evaluateSerialRange(firstTrimmed, lastTrimmed);

    for (const existing of receiptMovements) {
      if (existing.formTypeId !== line.formTypeId) continue;

      let overlaps = false;
      if (
        candidateEval.isNumericRange &&
        existing.isNumericRange &&
        candidateEval.serialPrefix === existing.serialPrefix
      ) {
        overlaps = !(
          candidateEval.rangeEnd < existing.rangeStart ||
          candidateEval.rangeStart > existing.rangeEnd
        );
      } else if (
        firstTrimmed === existing.firstSerial ||
        lastTrimmed === existing.lastSerial ||
        firstTrimmed === existing.lastSerial ||
        lastTrimmed === existing.firstSerial
      ) {
        overlaps = true;
      }

      if (overlaps) {
        conflicts.push({
          lineKey: line.key,
          formTypeName: line.formTypeName,
          candidateFirst: firstTrimmed,
          candidateLast: lastTrimmed,
          existingDocNumber: existing.documentNumber,
          existingDate: existing.date,
          existingFirst: existing.firstSerial,
          existingLast: existing.lastSerial,
        });
      }
    }

    // Also check intra-voucher overlap with preceding lines in the same form
    for (let j = 0; j < i; j++) {
      const prev = lines[j];
      if (prev.formTypeId !== line.formTypeId) continue;
      const prevFirst = prev.firstSerial.trim();
      const prevLast = prev.lastSerial.trim();
      if (!prevFirst || !prevLast) continue;

      const prevEval = evaluateSerialRange(prevFirst, prevLast);
      let intraOverlap = false;
      if (
        candidateEval.isNumericRange &&
        prevEval.isNumericRange &&
        candidateEval.serialPrefix === prevEval.serialPrefix
      ) {
        intraOverlap = !(
          candidateEval.rangeEnd < prevEval.rangeStart ||
          candidateEval.rangeStart > prevEval.rangeEnd
        );
      } else if (firstTrimmed === prevFirst || lastTrimmed === prevLast) {
        intraOverlap = true;
      }

      if (intraOverlap) {
        conflicts.push({
          lineKey: line.key,
          formTypeName: line.formTypeName,
          candidateFirst: firstTrimmed,
          candidateLast: lastTrimmed,
          existingDocNumber: 'نفس المستند الحالي',
          existingDate: 'الآن',
          existingFirst: prevFirst,
          existingLast: prevLast,
        });
      }
    }
  }

  return conflicts;
}
