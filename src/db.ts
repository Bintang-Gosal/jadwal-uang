import Dexie, { type Table } from 'dexie';
import {
  DEFAULT_TIMEZONE,
  SETTINGS_SINGLETON_ID,
  type AppSettings,
  type Budget,
  type Category,
  type CategoryKind,
  type DailyCheckin,
  type ScheduleEvent,
  type Transaction,
  type Wallet,
  type WalletKind,
} from './types';
import {
  addDays,
  assertIntegerIdr,
  createUuid,
  getLocalDateString,
  getLocalMonthString,
  localDateTimeToUtcIso,
} from './domain';

class JadwalUangDatabase extends Dexie {
  schedule_events!: Table<ScheduleEvent, string>;
  daily_checkins!: Table<DailyCheckin, string>;
  categories!: Table<Category, string>;
  wallets!: Table<Wallet, string>;
  transactions!: Table<Transaction, string>;
  budgets!: Table<Budget, string>;
  settings!: Table<AppSettings, string>;

  constructor() {
    super('jadwal_uang_db');

    this.version(1).stores({
      schedule_events: 'id, local_date, series_id, parent_event_id, category_id, updated_at',
      daily_checkins: 'id, &date, updated_at',
      categories: 'id, kind, archived, sort_order',
      wallets: 'id, kind, archived',
      transactions: 'id, kind, wallet_id, to_wallet_id, category_id, local_date, local_month, occurred_at_utc',
      budgets: 'id, category_id, effective_month',
      settings: 'id',
    });
  }
}

export const db = new JadwalUangDatabase();

// ---------- Seed Defaults (No fake transactions!) ----------

function buildDefaultCategories(now: string): Category[] {
  const expenseCats: Array<{ name: string; color: string; icon: string }> = [
    { name: 'Makan & Minum', color: '#f97316', icon: 'utensils' },
    { name: 'Transportasi', color: '#58a6ff', icon: 'bus' },
    { name: 'Tagihan & Utilitas', color: '#f85149', icon: 'receipt' },
    { name: 'Belanja Harian', color: '#a371f7', icon: 'shopping-bag' },
    { name: 'Kesehatan', color: '#39d353', icon: 'heart' },
    { name: 'Hiburan', color: '#d29922', icon: 'gamepad' },
    { name: 'Biaya Admin', color: '#8b949e', icon: 'credit-card' },
  ];

  const incomeCats: Array<{ name: string; color: string; icon: string }> = [
    { name: 'Gaji', color: '#39d353', icon: 'briefcase' },
    { name: 'Bonus & Freelance', color: '#2bbac5', icon: 'sparkles' },
    { name: 'Lainnya', color: '#8b949e', icon: 'wallet' },
  ];

  const scheduleCats: Array<{ name: string; color: string; icon: string }> = [
    { name: 'Kerja', color: '#58a6ff', icon: 'briefcase' },
    { name: 'Pribadi', color: '#a371f7', icon: 'user' },
    { name: 'Keuangan', color: '#39d353', icon: 'wallet' },
    { name: 'Kesehatan', color: '#f85149', icon: 'heart' },
    { name: 'Belajar', color: '#d29922', icon: 'book' },
  ];

  const rows: Category[] = [];
  const push = (list: typeof expenseCats, kind: CategoryKind) => {
    list.forEach((c, idx) => {
      rows.push({
        id: createUuid(),
        name: c.name,
        kind,
        color: c.color,
        icon: c.icon,
        sort_order: idx,
        archived: false,
        created_at: now,
        updated_at: now,
      });
    });
  };
  push(expenseCats, 'expense');
  push(incomeCats, 'income');
  push(scheduleCats, 'schedule');
  return rows;
}

function buildDefaultWallets(now: string): Wallet[] {
  const starters: Array<{ name: string; kind: WalletKind }> = [
    { name: 'Tunai', kind: 'cash' },
    { name: 'Rekening Bank', kind: 'bank' },
    { name: 'E-Wallet', kind: 'ewallet' },
  ];
  return starters.map((w) => ({
    id: createUuid(),
    name: w.name,
    kind: w.kind,
    currency: 'IDR',
    initial_balance_idr: 0,
    archived: false,
    created_at: now,
    updated_at: now,
  }));
}

let initPromise: Promise<void> | null = null;

export async function initializeDatabase(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const now = new Date().toISOString();
      await db.transaction(
        'rw',
        [db.settings, db.categories, db.wallets],
        async () => {
          const existingSettings = await db.settings.get(SETTINGS_SINGLETON_ID);
          if (!existingSettings) {
            await db.settings.put({
              id: SETTINGS_SINGLETON_ID,
              timezone: DEFAULT_TIMEZONE,
              locale: 'id-ID',
              currency: 'IDR',
              last_backup_at: null,
              backup_reminder_days: 7,
              updated_at: now,
            });
          }

          const catCount = await db.categories.count();
          if (catCount === 0) {
            await db.categories.bulkPut(buildDefaultCategories(now));
          }

          const walletCount = await db.wallets.count();
          if (walletCount === 0) {
            await db.wallets.bulkPut(buildDefaultWallets(now));
          }
        },
      );
    })();
  }
  return initPromise;
}

// ---------- Repository: Settings ----------

export async function getSettings(): Promise<AppSettings> {
  const existing = await db.settings.get(SETTINGS_SINGLETON_ID);
  if (existing) return existing;
  const fallback: AppSettings = {
    id: SETTINGS_SINGLETON_ID,
    timezone: DEFAULT_TIMEZONE,
    locale: 'id-ID',
    currency: 'IDR',
    last_backup_at: null,
    backup_reminder_days: 7,
    updated_at: new Date().toISOString(),
  };
  await db.settings.put(fallback);
  return fallback;
}

export async function updateSettings(
  patch: Partial<Pick<AppSettings, 'timezone' | 'backup_reminder_days' | 'last_backup_at'>>,
): Promise<AppSettings> {
  const current = await getSettings();
  const next: AppSettings = {
    ...current,
    ...patch,
    updated_at: new Date().toISOString(),
  };
  await db.settings.put(next);
  return next;
}

// ---------- Repository: Daily Check-ins (Rp0 / No Spend Day) ----------

export async function upsertDailyCheckin(
  date: string,
  isNoSpend: boolean,
  note?: string,
): Promise<DailyCheckin> {
  const existing = await db.daily_checkins.where('date').equals(date).first();
  const record: DailyCheckin = {
    id: existing?.id ?? createUuid(),
    date,
    is_no_spend: isNoSpend,
    note: note !== undefined ? note : existing?.note,
    updated_at: new Date().toISOString(),
  };
  await db.daily_checkins.put(record);
  return record;
}

// ---------- Repository: Categories ----------

export async function saveCategory(input: {
  id?: string;
  name: string;
  kind: CategoryKind;
  color: string;
  icon: string;
  sort_order?: number;
  archived?: boolean;
}): Promise<Category> {
  const now = new Date().toISOString();
  if (input.id) {
    const existing = await db.categories.get(input.id);
    if (existing) {
      const updated: Category = {
        ...existing,
        name: input.name.trim(),
        color: input.color,
        icon: input.icon,
        sort_order: input.sort_order ?? existing.sort_order,
        archived: input.archived ?? existing.archived,
        updated_at: now,
      };
      await db.categories.put(updated);
      return updated;
    }
  }
  const siblings = await db.categories.where('kind').equals(input.kind).count();
  const created: Category = {
    id: createUuid(),
    name: input.name.trim(),
    kind: input.kind,
    color: input.color,
    icon: input.icon,
    sort_order: input.sort_order ?? siblings,
    archived: false,
    created_at: now,
    updated_at: now,
  };
  await db.categories.put(created);
  return created;
}

export async function setCategoryArchived(id: string, archived: boolean): Promise<void> {
  const existing = await db.categories.get(id);
  if (!existing) return;
  await db.categories.put({
    ...existing,
    archived,
    updated_at: new Date().toISOString(),
  });
}

// ---------- Repository: Wallets ----------

export async function saveWallet(input: {
  id?: string;
  name: string;
  kind: WalletKind;
  initial_balance_idr: number;
  archived?: boolean;
}): Promise<Wallet> {
  const now = new Date().toISOString();
  const balance = assertIntegerIdr(input.initial_balance_idr);
  if (input.id) {
    const existing = await db.wallets.get(input.id);
    if (existing) {
      const updated: Wallet = {
        ...existing,
        name: input.name.trim(),
        kind: input.kind,
        initial_balance_idr: balance,
        archived: input.archived ?? existing.archived,
        updated_at: now,
      };
      await db.wallets.put(updated);
      return updated;
    }
  }
  const created: Wallet = {
    id: createUuid(),
    name: input.name.trim(),
    kind: input.kind,
    currency: 'IDR',
    initial_balance_idr: balance,
    archived: false,
    created_at: now,
    updated_at: now,
  };
  await db.wallets.put(created);
  return created;
}

export async function setWalletArchived(id: string, archived: boolean): Promise<void> {
  const existing = await db.wallets.get(id);
  if (!existing) return;
  await db.wallets.put({
    ...existing,
    archived,
    updated_at: new Date().toISOString(),
  });
}

// ---------- Repository: Transactions ----------

export interface SaveTransactionInput {
  id?: string;
  kind: 'income' | 'expense' | 'transfer';
  amount_idr: number;
  wallet_id: string;
  to_wallet_id?: string | null;
  category_id?: string | null;
  local_date: string; // YYYY-MM-DD
  local_time: string; // HH:mm
  timezone: string;
  notes?: string;
}

export async function saveTransaction(input: SaveTransactionInput): Promise<Transaction> {
  const amount = Math.abs(assertIntegerIdr(input.amount_idr));
  if (amount <= 0) {
    throw new Error('Nominal harus lebih dari Rp0.');
  }
  if (input.kind === 'transfer' && (!input.to_wallet_id || input.to_wallet_id === input.wallet_id)) {
    throw new Error('Pilih dompet tujuan yang berbeda dari dompet asal.');
  }
  const now = new Date().toISOString();
  const occurredUtc = localDateTimeToUtcIso(input.local_date, input.local_time || '12:00', input.timezone);
  const localDate = input.local_date;
  const localMonth = localDate.slice(0, 7);

  const existing = input.id ? await db.transactions.get(input.id) : undefined;
  const record: Transaction = {
    id: existing?.id ?? createUuid(),
    kind: input.kind,
    amount_idr: amount,
    wallet_id: input.wallet_id,
    to_wallet_id: input.kind === 'transfer' ? (input.to_wallet_id ?? null) : null,
    category_id: input.kind === 'transfer' ? null : (input.category_id ?? null),
    occurred_at_utc: occurredUtc,
    local_date: localDate,
    local_month: localMonth,
    timezone: input.timezone,
    notes: input.notes?.trim() || undefined,
    created_at: existing?.created_at ?? now,
    updated_at: now,
  };

  await db.transactions.put(record);
  return record;
}

export async function deleteTransaction(id: string): Promise<void> {
  await db.transactions.delete(id);
}

// ---------- Repository: Budgets ----------

export async function saveBudget(input: {
  id?: string;
  category_id: string | null;
  amount_idr: number;
  effective_month: string;
}): Promise<Budget> {
  const amount = Math.max(0, assertIntegerIdr(input.amount_idr));
  const now = new Date().toISOString();

  // Check if a budget already exists for exact same category_id + effective_month
  const all = await db.budgets.toArray();
  const sameSlot = all.find(
    (b) =>
      b.category_id === input.category_id &&
      b.effective_month === input.effective_month &&
      b.id !== input.id,
  );
  if (sameSlot) {
    const updated: Budget = {
      ...sameSlot,
      amount_idr: amount,
      updated_at: now,
    };
    await db.budgets.put(updated);
    return updated;
  }

  const existing = input.id ? await db.budgets.get(input.id) : undefined;
  const record: Budget = {
    id: existing?.id ?? createUuid(),
    category_id: input.category_id,
    amount_idr: amount,
    effective_month: input.effective_month,
    created_at: existing?.created_at ?? now,
    updated_at: now,
  };
  await db.budgets.put(record);
  return record;
}

export async function deleteBudget(id: string): Promise<void> {
  await db.budgets.delete(id);
}

// ---------- Repository: Schedule Events (Single & Recurring Series) ----------

export type RecurringScope = 'single' | 'future' | 'all';

export interface SaveEventInput {
  id?: string;
  title: string;
  notes?: string;
  local_date: string; // YYYY-MM-DD
  all_day: boolean;
  start_time: string; // HH:mm
  end_time?: string; // HH:mm
  timezone: string;
  category_id?: string | null;
  color?: string | null;
  recurrence: ScheduleEvent['recurrence'];
  completed?: boolean;
}

function buildEventTimes(input: Pick<SaveEventInput, 'local_date' | 'all_day' | 'start_time' | 'end_time' | 'timezone'>) {
  const startUtc = input.all_day
    ? localDateTimeToUtcIso(input.local_date, '00:00', input.timezone)
    : localDateTimeToUtcIso(input.local_date, input.start_time || '09:00', input.timezone);
  const endUtc =
    !input.all_day && input.end_time
      ? localDateTimeToUtcIso(input.local_date, input.end_time, input.timezone)
      : null;
  return { startUtc, endUtc };
}

export async function createScheduleEvent(input: SaveEventInput): Promise<ScheduleEvent> {
  const now = new Date().toISOString();
  const { startUtc, endUtc } = buildEventTimes(input);
  const isRecurring = input.recurrence.freq !== 'none';
  const id = createUuid();
  const event: ScheduleEvent = {
    id,
    title: input.title.trim(),
    notes: input.notes?.trim() || undefined,
    start_utc: startUtc,
    end_utc: endUtc,
    all_day: input.all_day,
    local_date: input.local_date,
    end_local_date: input.local_date,
    timezone: input.timezone,
    category_id: input.category_id ?? null,
    color: input.color ?? null,
    recurrence: {
      freq: input.recurrence.freq,
      interval: Math.max(1, Math.round(input.recurrence.interval ?? 1)),
      until: isRecurring ? (input.recurrence.until || null) : null,
    },
    series_id: isRecurring ? id : null,
    parent_event_id: null,
    occurrence_date: null,
    completed: Boolean(input.completed),
    completed_dates: [],
    excluded_dates: [],
    created_at: now,
    updated_at: now,
  };
  await db.schedule_events.put(event);
  return event;
}

export async function updateScheduleEventWithScope(
  originalEvent: ScheduleEvent,
  occurrenceDate: string,
  input: SaveEventInput,
  scope: RecurringScope,
): Promise<void> {
  const now = new Date().toISOString();
  const { startUtc, endUtc } = buildEventTimes(input);
  const isSeries = originalEvent.recurrence.freq !== 'none';

  if (!isSeries || scope === 'all') {
    const newIsRecurring = input.recurrence.freq !== 'none';
    const updated: ScheduleEvent = {
      ...originalEvent,
      title: input.title.trim(),
      notes: input.notes?.trim() || undefined,
      start_utc: startUtc,
      end_utc: endUtc,
      all_day: input.all_day,
      local_date: input.local_date,
      end_local_date: input.local_date,
      timezone: input.timezone,
      category_id: input.category_id ?? null,
      color: input.color ?? null,
      recurrence: {
        freq: input.recurrence.freq,
        interval: Math.max(1, Math.round(input.recurrence.interval ?? 1)),
        until: newIsRecurring ? (input.recurrence.until || null) : null,
      },
      series_id: newIsRecurring ? (originalEvent.series_id ?? originalEvent.id) : null,
      completed: newIsRecurring ? false : (input.completed ?? originalEvent.completed),
      updated_at: now,
    };
    await db.schedule_events.put(updated);
    return;
  }

  if (scope === 'single') {
    await db.transaction('rw', db.schedule_events, async () => {
      const excluded = Array.from(new Set([...(originalEvent.excluded_dates ?? []), occurrenceDate]));
      await db.schedule_events.put({
        ...originalEvent,
        excluded_dates: excluded,
        updated_at: now,
      });

      const wasCompleted = (originalEvent.completed_dates ?? []).includes(occurrenceDate);
      const override: ScheduleEvent = {
        id: createUuid(),
        title: input.title.trim(),
        notes: input.notes?.trim() || undefined,
        start_utc: startUtc,
        end_utc: endUtc,
        all_day: input.all_day,
        local_date: input.local_date,
        end_local_date: input.local_date,
        timezone: input.timezone,
        category_id: input.category_id ?? null,
        color: input.color ?? null,
        recurrence: { freq: 'none', interval: 1, until: null },
        series_id: originalEvent.series_id ?? originalEvent.id,
        parent_event_id: originalEvent.id,
        occurrence_date: occurrenceDate,
        completed: input.completed ?? wasCompleted,
        completed_dates: [],
        excluded_dates: [],
        created_at: now,
        updated_at: now,
      };
      await db.schedule_events.put(override);
    });
    return;
  }

  // scope === 'future': truncate original before occurrenceDate, create new series from input.local_date
  await db.transaction('rw', db.schedule_events, async () => {
    if (occurrenceDate <= originalEvent.local_date) {
      const newIsRecurring = input.recurrence.freq !== 'none';
      await db.schedule_events.put({
        ...originalEvent,
        title: input.title.trim(),
        notes: input.notes?.trim() || undefined,
        start_utc: startUtc,
        end_utc: endUtc,
        all_day: input.all_day,
        local_date: input.local_date,
        end_local_date: input.local_date,
        timezone: input.timezone,
        category_id: input.category_id ?? null,
        color: input.color ?? null,
        recurrence: {
          freq: input.recurrence.freq,
          interval: Math.max(1, Math.round(input.recurrence.interval ?? 1)),
          until: newIsRecurring ? (input.recurrence.until || null) : null,
        },
        updated_at: now,
      });
      return;
    }

    const dayBefore = addDays(occurrenceDate, -1);
    const trimmedExcluded = (originalEvent.excluded_dates ?? []).filter((d) => d < occurrenceDate);
    const trimmedCompleted = (originalEvent.completed_dates ?? []).filter((d) => d < occurrenceDate);
    await db.schedule_events.put({
      ...originalEvent,
      recurrence: {
        ...originalEvent.recurrence,
        until: dayBefore,
      },
      excluded_dates: trimmedExcluded,
      completed_dates: trimmedCompleted,
      updated_at: now,
    });

    const newId = createUuid();
    const newIsRecurring = input.recurrence.freq !== 'none';
    const nextSeries: ScheduleEvent = {
      id: newId,
      title: input.title.trim(),
      notes: input.notes?.trim() || undefined,
      start_utc: startUtc,
      end_utc: endUtc,
      all_day: input.all_day,
      local_date: input.local_date,
      end_local_date: input.local_date,
      timezone: input.timezone,
      category_id: input.category_id ?? null,
      color: input.color ?? null,
      recurrence: {
        freq: input.recurrence.freq,
        interval: Math.max(1, Math.round(input.recurrence.interval ?? 1)),
        until: newIsRecurring ? (input.recurrence.until || null) : null,
      },
      series_id: originalEvent.series_id ?? originalEvent.id,
      parent_event_id: null,
      occurrence_date: null,
      completed: newIsRecurring ? false : Boolean(input.completed),
      completed_dates: [],
      excluded_dates: [],
      created_at: now,
      updated_at: now,
    };
    await db.schedule_events.put(nextSeries);
  });
}

export async function deleteScheduleEventWithScope(
  event: ScheduleEvent,
  occurrenceDate: string,
  scope: RecurringScope,
): Promise<void> {
  const now = new Date().toISOString();
  const isSeries = event.recurrence.freq !== 'none';

  if (!isSeries || scope === 'all') {
    await db.schedule_events.delete(event.id);
    return;
  }

  if (scope === 'single') {
    const excluded = Array.from(new Set([...(event.excluded_dates ?? []), occurrenceDate]));
    await db.schedule_events.put({
      ...event,
      excluded_dates: excluded,
      updated_at: now,
    });
    return;
  }

  // scope === 'future'
  if (occurrenceDate <= event.local_date) {
    await db.schedule_events.delete(event.id);
    return;
  }
  const dayBefore = addDays(occurrenceDate, -1);
  await db.schedule_events.put({
    ...event,
    recurrence: {
      ...event.recurrence,
      until: dayBefore,
    },
    excluded_dates: (event.excluded_dates ?? []).filter((d) => d < occurrenceDate),
    completed_dates: (event.completed_dates ?? []).filter((d) => d < occurrenceDate),
    updated_at: now,
  });
}

export async function toggleScheduleOccurrenceCompleted(
  event: ScheduleEvent,
  occurrenceDate: string,
): Promise<void> {
  const now = new Date().toISOString();
  if (event.recurrence.freq === 'none') {
    await db.schedule_events.put({
      ...event,
      completed: !event.completed,
      updated_at: now,
    });
    return;
  }
  const set = new Set(event.completed_dates ?? []);
  if (set.has(occurrenceDate)) {
    set.delete(occurrenceDate);
  } else {
    set.add(occurrenceDate);
  }
  await db.schedule_events.put({
    ...event,
    completed_dates: Array.from(set).sort(),
    updated_at: now,
  });
}

// ---------- Reset / Wipe All Local Data ----------

export async function wipeAllLocalData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.schedule_events,
      db.daily_checkins,
      db.categories,
      db.wallets,
      db.transactions,
      db.budgets,
      db.settings,
    ],
    async () => {
      await Promise.all([
        db.schedule_events.clear(),
        db.daily_checkins.clear(),
        db.categories.clear(),
        db.wallets.clear(),
        db.transactions.clear(),
        db.budgets.clear(),
        db.settings.clear(),
      ]);
    },
  );
  initPromise = null;
}

export async function exportAllTables() {
  const [schedule_events, daily_checkins, categories, wallets, transactions, budgets, settings] =
    await Promise.all([
      db.schedule_events.toArray(),
      db.daily_checkins.toArray(),
      db.categories.toArray(),
      db.wallets.toArray(),
      db.transactions.toArray(),
      db.budgets.toArray(),
      db.settings.toArray(),
    ]);
  return {
    schedule_events,
    daily_checkins,
    categories,
    wallets,
    transactions,
    budgets,
    settings,
  };
}

export async function importAllTables(
  data: {
    schedule_events: ScheduleEvent[];
    daily_checkins: DailyCheckin[];
    categories: Category[];
    wallets: Wallet[];
    transactions: Transaction[];
    budgets: Budget[];
    settings: AppSettings[];
  },
  mode: 'merge' | 'replace',
): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.schedule_events,
      db.daily_checkins,
      db.categories,
      db.wallets,
      db.transactions,
      db.budgets,
      db.settings,
    ],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          db.schedule_events.clear(),
          db.daily_checkins.clear(),
          db.categories.clear(),
          db.wallets.clear(),
          db.transactions.clear(),
          db.budgets.clear(),
          db.settings.clear(),
        ]);
      }

      if (data.categories.length > 0) await db.categories.bulkPut(data.categories);
      if (data.wallets.length > 0) await db.wallets.bulkPut(data.wallets);
      if (data.schedule_events.length > 0) await db.schedule_events.bulkPut(data.schedule_events);
      if (data.transactions.length > 0) await db.transactions.bulkPut(data.transactions);
      if (data.budgets.length > 0) await db.budgets.bulkPut(data.budgets);
      if (data.settings.length > 0) await db.settings.bulkPut(data.settings);

      // Merge daily_checkins safely by unique `date` keeping newest updated_at
      if (data.daily_checkins.length > 0) {
        for (const incoming of data.daily_checkins) {
          if (mode === 'replace') {
            await db.daily_checkins.put(incoming);
          } else {
            const existing = await db.daily_checkins.where('date').equals(incoming.date).first();
            if (!existing || incoming.updated_at >= existing.updated_at) {
              await db.daily_checkins.put({
                ...incoming,
                id: existing?.id ?? incoming.id,
              });
            }
          }
        }
      }
    },
  );
  initPromise = null;
  await initializeDatabase();
}

// Re-export helpers commonly used alongside db actions
export { getLocalDateString, getLocalMonthString };
