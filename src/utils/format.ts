import { SystemConfig } from '../types';

export function formatMoney(amount: number, decimals = 2): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return safe.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatUsd(amount: number, config: SystemConfig): string {
  return `${config.primaryCurrencySymbol}${formatMoney(amount, 2)}`;
}

export function formatBs(amountUsd: number, config: SystemConfig): string {
  return `${config.secondaryCurrencySymbol} ${formatMoney(amountUsd * config.exchangeRate, 2)}`;
}

export function formatDual(amountUsd: number, config: SystemConfig): string {
  if (!config.features.dualCurrency) {
    return formatUsd(amountUsd, config);
  }
  return `${formatUsd(amountUsd, config)} (${formatBs(amountUsd, config)})`;
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function nowTimeStr(): string {
  return new Date().toTimeString().slice(0, 8);
}

export function addDaysIso(dateIso: string, days: number): string {
  const d = new Date(`${dateIso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysDiffFromToday(dueDateIso: string): number {
  const today = new Date(`${todayIso()}T00:00:00`).getTime();
  const due = new Date(`${dueDateIso}T00:00:00`).getTime();
  return Math.round((today - due) / (1000 * 60 * 60 * 24));
}

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
