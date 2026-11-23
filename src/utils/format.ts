import { CURRENCIES } from '@/constants';

/**
 * Money formatting.
 *
 * Intl.NumberFormat is available in Hermes with the full-ICU build Expo
 * ships, but we still guard it: a missing locale data set should degrade
 * to a readable string, not throw inside a list row.
 */
export function formatMoney(
  amount: number | null | undefined,
  currency = 'USD',
  options: { compact?: boolean; locale?: string } = {},
): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '—';

  const meta = CURRENCIES.find((c) => c.code === currency);
  const decimals = meta?.decimals ?? 2;

  try {
    return new Intl.NumberFormat(options.locale ?? undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: options.compact ? 0 : decimals,
      maximumFractionDigits: decimals,
      notation: options.compact && amount >= 10_000 ? 'compact' : 'standard',
    }).format(amount);
  } catch {
    const symbol = meta?.symbol ?? `${currency} `;
    return `${symbol}${amount.toFixed(decimals)}`;
  }
}

/** Short form for tallies: 1200 -> "1.2k". */
export function formatCount(value: number | null | undefined): string {
  const n = value ?? 0;
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, '')}k`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}m`;
}

/**
 * Vote split as whole percentages that always sum to 100.
 *
 * Rounding each side independently can produce 49% / 50%, which looks
 * broken next to a full-width bar. The larger side absorbs the
 * remainder instead.
 */
export function voteSplit(
  buy: number,
  wait: number,
): {
  buyPct: number;
  waitPct: number;
  total: number;
} {
  const total = Math.max(0, buy) + Math.max(0, wait);
  if (total === 0) return { buyPct: 0, waitPct: 0, total: 0 };

  const rawBuy = (buy / total) * 100;
  const buyPct = Math.round(rawBuy);
  return { buyPct, waitPct: 100 - buyPct, total };
}

/** Relative time, e.g. "3h ago". Deliberately terse for dense lists. */
export function timeAgo(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';

  const seconds = Math.floor((now.getTime() - then) / 1000);
  if (seconds < 45) return 'just now';
  if (seconds < 90) return '1m ago';

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

/** Countdown to a closing time, e.g. "closes in 4h". */
export function timeRemaining(
  iso: string | null | undefined,
  now: Date = new Date(),
): {
  label: string;
  expired: boolean;
  urgent: boolean;
} {
  if (!iso) return { label: '', expired: false, urgent: false };

  const end = new Date(iso).getTime();
  if (Number.isNaN(end)) return { label: '', expired: false, urgent: false };

  const ms = end - now.getTime();
  if (ms <= 0) return { label: 'Voting closed', expired: true, urgent: false };

  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return { label: `${minutes}m left`, expired: false, urgent: true };

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { label: `${hours}h left`, expired: false, urgent: hours < 6 };

  const days = Math.floor(hours / 24);
  return { label: `${days}d left`, expired: false, urgent: false };
}

/** "12 November 2026" - used on decision history and profiles. */
export function formatDate(iso: string | null | undefined, locale?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatMonth(iso: string, locale?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(locale, { month: 'short', year: '2-digit' }).format(date);
  } catch {
    return iso.slice(0, 7);
  }
}

/** First letter(s) for a fallback avatar. */
export function initials(name: string | null | undefined): string {
  const source = (name ?? '').trim();
  if (!source) return '?';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return (parts[0] ?? '?').slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`.toUpperCase();
}

export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/** Pluralise without pulling in a library. */
export function plural(count: number, one: string, many = `${one}s`): string {
  return count === 1 ? one : many;
}
