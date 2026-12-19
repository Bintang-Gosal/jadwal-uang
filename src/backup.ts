import { z } from 'zod';
import type { BackupPayload, Category, Transaction, Wallet } from './types';
import { exportAllTables, importAllTables, updateSettings } from './db';
import { getLocalDateString, getLocalTimeString } from './domain';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const isoMonthRegex = /^\d{4}-\d{2}$/;

const recurrenceSchema = z.object({
  freq: z.enum(['none', 'daily', 'weekly', 'monthly', 'yearly']),
  interval: z.number().int().positive().optional(),
  until: z.string().regex(isoDateRegex).nullable().optional(),
});

const scheduleEventSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  notes: z.string().optional(),
  start_utc: z.string().min(1),
  end_utc: z.string().nullable().optional(),
  all_day: z.boolean(),
  local_date: z.string().regex(isoDateRegex),
  end_local_date: z.string().regex(isoDateRegex).nullable().optional(),
  timezone: z.string().min(1),
  category_id: z.string().nullable().optional(),
  color: z.string().nullable().optional(),
  recurrence: recurrenceSchema,
  series_id: z.string().nullable().optional(),
  parent_event_id: z.string().nullable().optional(),
  occurrence_date: z.string().regex(isoDateRegex).nullable().optional(),
  completed: z.boolean(),
  completed_dates: z.array(z.string().regex(isoDateRegex)).default([]),
  excluded_dates: z.array(z.string().regex(isoDateRegex)).default([]),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
});

const dailyCheckinSchema = z.object({
  id: z.string().min(1),
  date: z.string().regex(isoDateRegex),
  is_no_spend: z.boolean(),
  note: z.string().optional(),
  updated_at: z.string().min(1),
});

const categorySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(['schedule', 'expense', 'income']),
  color: z.string().min(1),
  icon: z.string().min(1),
  sort_order: z.number().int(),
  archived: z.boolean(),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
});

const walletSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(['cash', 'bank', 'ewallet']),
  currency: z.literal('IDR'),
  initial_balance_idr: z.number().int(),
  archived: z.boolean(),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
});

const transactionSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['income', 'expense', 'transfer']),
  amount_idr: z.number().int().positive(),
  wallet_id: z.string().min(1),
  to_wallet_id: z.string().nullable().optional(),
  category_id: z.string().nullable().optional(),
  occurred_at_utc: z.string().min(1),
  local_date: z.string().regex(isoDateRegex),
  local_month: z.string().regex(isoMonthRegex),
  timezone: z.string().min(1),
  notes: z.string().optional(),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
});

const budgetSchema = z.object({
  id: z.string().min(1),
  category_id: z.string().nullable(),
  amount_idr: z.number().int().nonnegative(),
  effective_month: z.string().regex(isoMonthRegex),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
});

const settingsSchema = z.object({
  id: z.string().min(1),
  timezone: z.string().min(1),
  locale: z.literal('id-ID'),
  currency: z.literal('IDR'),
  last_backup_at: z.string().nullable().optional(),
  backup_reminder_days: z.number().int().nonnegative(),
  updated_at: z.string().min(1),
});

export const backupPayloadSchema = z.object({
  app: z.literal('jadwal-uang'),
  schemaVersion: z.literal(1),
  exportedAt: z.string().min(1),
  data: z.object({
    schedule_events: z.array(scheduleEventSchema),
    daily_checkins: z.array(dailyCheckinSchema),
    categories: z.array(categorySchema),
    wallets: z.array(walletSchema),
    transactions: z.array(transactionSchema),
    budgets: z.array(budgetSchema),
    settings: z.array(settingsSchema),
  }),
});

export function parseBackupJson(rawText: string): BackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('File bukan JSON yang valid.');
  }
  const result = backupPayloadSchema.safeParse(parsed);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const path = firstIssue?.path.join('.') || 'root';
    throw new Error(`Struktur backup tidak valid pada "${path}": ${firstIssue?.message ?? 'format salah'}.`);
  }
  return result.data;
}

export function triggerDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadJsonBackup(timeZone: string): Promise<string> {
  const now = new Date();
  const data = await exportAllTables();
  const payload: BackupPayload = {
    app: 'jadwal-uang',
    schemaVersion: 1,
    exportedAt: now.toISOString(),
    data,
  };
  const dateStamp = getLocalDateString(now, timeZone);
  const filename = `jadwal-uang-backup-${dateStamp}.json`;
  triggerDownload(JSON.stringify(payload, null, 2), filename, 'application/json;charset=utf-8');
  await updateSettings({ last_backup_at: now.toISOString() });
  return filename;
}

export async function restoreJsonBackup(
  payload: BackupPayload,
  mode: 'merge' | 'replace',
): Promise<void> {
  await importAllTables(payload.data, mode);
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildTransactionsCsv(
  transactions: Transaction[],
  wallets: Wallet[],
  categories: Category[],
): string {
  const walletMap = new Map(wallets.map((w) => [w.id, w.name]));
  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

  const headers = [
    'ID',
    'Tanggal',
    'Bulan',
    'Waktu',
    'Zona Waktu',
    'Jenis',
    'Nominal (IDR)',
    'Dompet Asal',
    'Dompet Tujuan',
    'Kategori',
    'Catatan',
  ];

  const kindLabel: Record<Transaction['kind'], string> = {
    expense: 'Pengeluaran',
    income: 'Pemasukan',
    transfer: 'Transfer',
  };

  const sorted = [...transactions].sort((a, b) => {
    if (a.local_date !== b.local_date) return b.local_date.localeCompare(a.local_date);
    return b.occurred_at_utc.localeCompare(a.occurred_at_utc);
  });

  const rows = sorted.map((tx) => [
    tx.id,
    tx.local_date,
    tx.local_month,
    getLocalTimeString(tx.occurred_at_utc, tx.timezone),
    tx.timezone,
    kindLabel[tx.kind],
    Math.round(tx.amount_idr),
    walletMap.get(tx.wallet_id) ?? tx.wallet_id,
    tx.to_wallet_id ? (walletMap.get(tx.to_wallet_id) ?? tx.to_wallet_id) : '',
    tx.category_id ? (categoryMap.get(tx.category_id) ?? '') : '',
    tx.notes ?? '',
  ]);

  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(','));
  // Prepend UTF-8 BOM for clean Excel/Spreadsheet opening in Indonesia
  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadTransactionsCsv(
  transactions: Transaction[],
  wallets: Wallet[],
  categories: Category[],
  timeZone: string,
): string {
  const csv = buildTransactionsCsv(transactions, wallets, categories);
  const dateStamp = getLocalDateString(new Date(), timeZone);
  const filename = `jadwal-uang-keuangan-${dateStamp}.csv`;
  triggerDownload(csv, filename, 'text/csv;charset=utf-8');
  return filename;
}

export async function getPersistentStorageStatus(): Promise<{
  supported: boolean;
  persisted: boolean;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persisted) {
    return { supported: false, persisted: false };
  }
  try {
    const persisted = await navigator.storage.persisted();
    return { supported: true, persisted };
  } catch {
    return { supported: false, persisted: false };
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false;
  }
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
