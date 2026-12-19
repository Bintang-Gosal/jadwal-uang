import { describe, expect, it } from 'vitest';
import {
  buildActivityGrid,
  calculateMonthlySummary,
  calculateWalletBalances,
  expandScheduleEvents,
  formatIDR,
  isBackupReminderDue,
  parseIDR,
} from '../src/domain';
import { parseBackupJson } from '../src/backup';
import type {
  Budget,
  Category,
  DailyCheckin,
  ScheduleEvent,
  Transaction,
  Wallet,
} from '../src/types';

const nowIso = '2026-12-19T05:00:00.000Z';

function makeWallet(overrides: Partial<Wallet> = {}): Wallet {
  return {
    id: 'w-1',
    name: 'Tunai',
    kind: 'cash',
    currency: 'IDR',
    initial_balance_idr: 100000,
    archived: false,
    created_at: nowIso,
    updated_at: nowIso,
    ...overrides,
  };
}

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx-1',
    kind: 'expense',
    amount_idr: 25000,
    wallet_id: 'w-1',
    to_wallet_id: null,
    category_id: 'c-food',
    occurred_at_utc: '2026-12-19T03:00:00.000Z',
    local_date: '2026-12-19',
    local_month: '2026-12',
    timezone: 'Asia/Jakarta',
    created_at: nowIso,
    updated_at: nowIso,
    ...overrides,
  };
}

function makeEvent(overrides: Partial<ScheduleEvent> = {}): ScheduleEvent {
  return {
    id: 'ev-1',
    title: 'Olahraga Pagi',
    start_utc: '2026-12-01T00:00:00.000Z',
    end_utc: '2026-12-01T01:00:00.000Z',
    all_day: false,
    local_date: '2026-12-01',
    end_local_date: '2026-12-01',
    timezone: 'Asia/Jakarta',
    category_id: null,
    color: '#58a6ff',
    recurrence: { freq: 'none', interval: 1, until: null },
    series_id: null,
    parent_event_id: null,
    occurrence_date: null,
    completed: false,
    completed_dates: [],
    excluded_dates: [],
    created_at: nowIso,
    updated_at: nowIso,
    ...overrides,
  };
}

describe('IDR helpers', () => {
  it('formats and parses integer Rupiah cleanly', () => {
    expect(formatIDR(150000)).toBe('Rp150.000');
    expect(formatIDR(-25000)).toBe('-Rp25.000');
    expect(formatIDR(0)).toBe('Rp0');
    expect(parseIDR('Rp 1.250.000')).toBe(1250000);
    expect(parseIDR('abc')).toBeNull();
  });
});

describe('Wallet balance & monthly summary', () => {
  const wallets = [
    makeWallet({ id: 'w-cash', name: 'Tunai', initial_balance_idr: 200000 }),
    makeWallet({ id: 'w-bank', name: 'Bank', kind: 'bank', initial_balance_idr: 1000000 }),
  ];

  const categories: Category[] = [
    {
      id: 'c-food',
      name: 'Makan',
      kind: 'expense',
      color: '#f97316',
      icon: 'utensils',
      sort_order: 0,
      archived: false,
      created_at: nowIso,
      updated_at: nowIso,
    },
    {
      id: 'c-salary',
      name: 'Gaji',
      kind: 'income',
      color: '#39d353',
      icon: 'briefcase',
      sort_order: 0,
      archived: false,
      created_at: nowIso,
      updated_at: nowIso,
    },
  ];

  const transactions: Transaction[] = [
    makeTx({ id: 't1', kind: 'income', amount_idr: 500000, wallet_id: 'w-bank', category_id: 'c-salary' }),
    makeTx({ id: 't2', kind: 'expense', amount_idr: 75000, wallet_id: 'w-cash', category_id: 'c-food' }),
    makeTx({
      id: 't3',
      kind: 'transfer',
      amount_idr: 300000,
      wallet_id: 'w-bank',
      to_wallet_id: 'w-cash',
      category_id: null,
    }),
  ];

  it('computes wallet running balances accurately including transfers', () => {
    const balances = calculateWalletBalances(wallets, transactions);
    const cash = balances.find((b) => b.wallet.id === 'w-cash');
    const bank = balances.find((b) => b.wallet.id === 'w-bank');

    // Tunai: 200k - 75k + 300k = 425k
    expect(cash?.balance_idr).toBe(425000);
    // Bank: 1,000k + 500k - 300k = 1,200k
    expect(bank?.balance_idr).toBe(1200000);
  });

  it('excludes transfers from monthly income/expense totals', () => {
    const summary = calculateMonthlySummary('2026-12', transactions, categories, []);
    expect(summary.income_idr).toBe(500000);
    expect(summary.expense_idr).toBe(75000);
    expect(summary.net_idr).toBe(425000);
    expect(summary.transfer_total_idr).toBe(300000);
  });

  it('resolves budgets by effective_month without altering older months', () => {
    const budgets: Budget[] = [
      {
        id: 'b-oct',
        category_id: null,
        amount_idr: 1000000,
        effective_month: '2026-10',
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: 'b-dec',
        category_id: null,
        amount_idr: 2000000,
        effective_month: '2026-12',
        created_at: nowIso,
        updated_at: nowIso,
      },
    ];

    const novSummary = calculateMonthlySummary('2026-11', [], categories, budgets);
    const decSummary = calculateMonthlySummary('2026-12', transactions, categories, budgets);

    expect(novSummary.total_budget?.budget.amount_idr).toBe(1000000);
    expect(decSummary.total_budget?.budget.amount_idr).toBe(2000000);
    expect(decSummary.total_budget?.remaining_idr).toBe(1925000);
  });
});

describe('Recurring schedule expansion', () => {
  it('expands daily, weekly, and clamps monthly end-of-month dates with exclusions', () => {
    const monthlyClamp = makeEvent({
      id: 'ev-month',
      local_date: '2026-01-31',
      recurrence: { freq: 'monthly', interval: 1, until: '2026-04-30' },
      excluded_dates: ['2026-03-31'],
      completed_dates: ['2026-02-28'],
    });

    const occs = expandScheduleEvents([monthlyClamp], '2026-01-01', '2026-04-30', 'Asia/Jakarta');
    expect(occs.map((o) => o.date)).toEqual(['2026-01-31', '2026-02-28', '2026-04-30']);
    expect(occs[1].completed).toBe(true);
    expect(occs[0].completed).toBe(false);
  });
});

describe('7x7 Activity Grid', () => {
  it('returns 49 days and distinguishes empty, no_spend, level1, and level2', () => {
    const checkins: DailyCheckin[] = [
      { id: 'ck-1', date: '2026-12-16', is_no_spend: true, updated_at: nowIso },
      // Marked Rp0, but later got an expense -> must automatically become green!
      { id: 'ck-2', date: '2026-12-17', is_no_spend: true, updated_at: nowIso },
    ];
    const txs: Transaction[] = [
      makeTx({ id: 't-17', local_date: '2026-12-17', local_month: '2026-12', amount_idr: 15000 }),
      makeTx({ id: 't-19', local_date: '2026-12-19', local_month: '2026-12', amount_idr: 20000 }),
    ];
    const evs: ScheduleEvent[] = [
      makeEvent({ id: 'e-18', local_date: '2026-12-18', completed: true }),
      makeEvent({ id: 'e-19', local_date: '2026-12-19', completed: true }),
    ];

    const grid = buildActivityGrid('2026-12-19', txs, evs, checkins, 'Asia/Jakarta');
    expect(grid.days).toHaveLength(49);

    const byDate = new Map(grid.days.map((d) => [d.date, d]));
    expect(byDate.get('2026-12-15')?.level).toBe('empty');
    expect(byDate.get('2026-12-16')?.level).toBe('no_spend');
    expect(byDate.get('2026-12-16')?.is_no_spend_effective).toBe(true);
    // Overridden Rp0 -> level1 green
    expect(byDate.get('2026-12-17')?.level).toBe('level1');
    expect(byDate.get('2026-12-17')?.no_spend_overridden).toBe(true);
    // Only schedule completed -> level1
    expect(byDate.get('2026-12-18')?.level).toBe('level1');
    // Both expense & completed schedule -> level2
    expect(byDate.get('2026-12-19')?.level).toBe('level2');
    // Streak: 16 (no_spend) -> 17 -> 18 -> 19 = 4 days
    expect(grid.active_streak).toBe(4);
    expect(grid.no_spend_count).toBe(1);
  });
});

describe('Backup validation & reminder', () => {
  it('validates a proper v1 JSON payload and rejects invalid ones', () => {
    const valid = JSON.stringify({
      app: 'jadwal-uang',
      schemaVersion: 1,
      exportedAt: nowIso,
      data: {
        schedule_events: [],
        daily_checkins: [],
        categories: [],
        wallets: [],
        transactions: [],
        budgets: [],
        settings: [],
      },
    });
    expect(parseBackupJson(valid).schemaVersion).toBe(1);
    expect(() => parseBackupJson('{"foo":"bar"}')).toThrow();
    expect(() => parseBackupJson('not json')).toThrow();
  });

  it('computes backup reminder correctly', () => {
    const now = new Date('2026-12-19T00:00:00.000Z');
    expect(isBackupReminderDue(null, 7, now, false)).toBe(false);
    expect(isBackupReminderDue(null, 7, now, true)).toBe(true);
    expect(isBackupReminderDue('2026-12-15T00:00:00.000Z', 7, now, true)).toBe(false);
    expect(isBackupReminderDue('2026-12-10T00:00:00.000Z', 7, now, true)).toBe(true);
  });
});
