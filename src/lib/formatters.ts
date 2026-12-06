import type { PaymentMethod, Sale, SalePaymentSplit } from '../types/erp';

const TIMEZONE = 'America/Sao_Paulo';
export const DEFAULT_CARD_MACHINE_FEE = 5;

export function isCardPaymentMethod(method: PaymentMethod): boolean {
  return method === 'DEBITO' || method === 'CREDITO';
}

export function computeSaleCardFee(
  payments: SalePaymentSplit[],
  defaultFee: number = DEFAULT_CARD_MACHINE_FEE,
): number {
  return roundMoney(
    payments.reduce((acc, p) => {
      if (!isCardPaymentMethod(p.method) || (Number(p.amount) || 0) <= 0) return acc;
      const fee =
        p.cardFee !== undefined ? Math.max(0, Number(p.cardFee) || 0) : Math.max(0, Number(defaultFee) || 0);
      return acc + roundMoney(fee);
    }, 0),
  );
}

export function getSaleNetProfit(sale: Pick<Sale, 'total' | 'costTotal' | 'cardFeeTotal'>): number {
  return roundMoney(sale.total - sale.costTotal - (sale.cardFeeTotal || 0));
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('pt-BR').format(Number.isFinite(value) ? value : 0);
}

export function toDate(input: unknown): Date | null {
  if (!input) return null;
  if (input instanceof Date) return Number.isNaN(input.getTime()) ? null : input;
  if (typeof input === 'string' || typeof input === 'number') {
    const parsed = new Date(input);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof input === 'object' && input !== null) {
    const record = input as {
      toDate?: () => Date;
      toMillis?: () => number;
      seconds?: number;
      _seconds?: number;
    };
    if (typeof record.toDate === 'function') {
      const converted = record.toDate();
      return converted instanceof Date && !Number.isNaN(converted.getTime()) ? converted : null;
    }
    if (typeof record.toMillis === 'function') {
      const parsed = new Date(record.toMillis());
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    }
    const seconds = typeof record.seconds === 'number' ? record.seconds : record._seconds;
    if (typeof seconds === 'number' && Number.isFinite(seconds)) {
      const parsed = new Date(seconds * 1000);
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    }
  }
  return null;
}

export function formatDateBR(input: unknown): string {
  const date = toDate(input);
  if (!date) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function formatDateTimeBR(input: unknown): string {
  const date = toDate(input);
  if (!date) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function toSaoPauloDateKey(input: unknown): string {
  const date = toDate(input);
  if (!date) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function generateDocId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16);
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${cleanPrefix}_${ts}_${rand}`;
}

export function validateDocumentDigits(doc: string): boolean {
  const digits = doc.replace(/\D/g, '');
  return digits.length === 11 || digits.length === 14;
}

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const escaped = raw.replace(/"/g, '""');
  return `"${escaped}"`;
}
