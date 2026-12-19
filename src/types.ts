export type RecurrenceFreq = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface RecurrenceRule {
  freq: RecurrenceFreq;
  interval?: number;
  until?: string | null; // YYYY-MM-DD inclusive
}

export interface ScheduleEvent {
  id: string; // UUID
  title: string;
  notes?: string;
  start_utc: string; // ISO UTC string
  end_utc?: string | null;
  all_day: boolean;
  local_date: string; // YYYY-MM-DD in event timezone
  end_local_date?: string | null; // YYYY-MM-DD
  timezone: string; // IANA timezone e.g. Asia/Jakarta
  category_id?: string | null;
  color?: string | null;
  recurrence: RecurrenceRule;
  series_id?: string | null; // links split recurring series
  parent_event_id?: string | null; // if this is a single occurrence override
  occurrence_date?: string | null; // original YYYY-MM-DD of overridden occurrence
  completed: boolean; // for non-recurring or single override
  completed_dates: string[]; // YYYY-MM-DD for recurring series
  excluded_dates: string[]; // YYYY-MM-DD excluded from recurring series
  created_at: string;
  updated_at: string;
}

export interface ScheduleOccurrence {
  occurrence_key: string; // `${event.id}:${date}`
  event_id: string;
  source_event: ScheduleEvent;
  date: string; // YYYY-MM-DD
  title: string;
  notes?: string;
  all_day: boolean;
  start_time: string | null; // HH:mm in display/event timezone
  end_time: string | null;
  timezone: string;
  category_id?: string | null;
  color?: string | null;
  is_recurring: boolean;
  is_override: boolean;
  completed: boolean;
}

export interface DailyCheckin {
  id: string; // UUID
  date: string; // YYYY-MM-DD (unique)
  is_no_spend: boolean;
  note?: string;
  updated_at: string;
}

export type CategoryKind = 'schedule' | 'expense' | 'income';

export interface Category {
  id: string; // UUID
  name: string;
  kind: CategoryKind;
  color: string; // hex
  icon: string;
  sort_order: number;
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export type WalletKind = 'cash' | 'bank' | 'ewallet';

export interface Wallet {
  id: string; // UUID
  name: string;
  kind: WalletKind;
  currency: 'IDR';
  initial_balance_idr: number; // integer Rupiah
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export type TransactionKind = 'income' | 'expense' | 'transfer';

export interface Transaction {
  id: string; // UUID
  kind: TransactionKind;
  amount_idr: number; // positive integer Rupiah
  wallet_id: string; // source wallet (or target wallet for income)
  to_wallet_id?: string | null; // only for transfer
  category_id?: string | null; // for income/expense
  occurred_at_utc: string; // ISO UTC string
  local_date: string; // YYYY-MM-DD locked at creation timezone
  local_month: string; // YYYY-MM locked at creation timezone
  timezone: string; // IANA timezone
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface Budget {
  id: string; // UUID
  category_id: string | null; // null = total monthly budget
  amount_idr: number; // integer Rupiah >= 0
  effective_month: string; // YYYY-MM
  created_at: string;
  updated_at: string;
}

export interface AppSettings {
  id: string; // UUID singleton
  timezone: string; // default Asia/Jakarta
  locale: 'id-ID';
  currency: 'IDR';
  last_backup_at?: string | null;
  backup_reminder_days: number;
  updated_at: string;
}

export interface WalletBalance {
  wallet: Wallet;
  balance_idr: number;
  total_income_idr: number;
  total_expense_idr: number;
  total_transfer_in_idr: number;
  total_transfer_out_idr: number;
}

export interface CategorySummaryItem {
  category_id: string | null;
  name: string;
  color: string;
  amount_idr: number;
  count: number;
}

export interface BudgetProgress {
  budget: Budget;
  category_name: string;
  category_color: string;
  spent_idr: number;
  remaining_idr: number; // negative if over budget
  percent: number;
  over_budget: boolean;
}

export interface MonthlySummary {
  month: string; // YYYY-MM
  income_idr: number;
  expense_idr: number;
  net_idr: number;
  transfer_total_idr: number;
  transaction_count: number;
  expense_by_category: CategorySummaryItem[];
  income_by_category: CategorySummaryItem[];
  total_budget: BudgetProgress | null;
  category_budgets: BudgetProgress[];
}

export type ActivityLevel = 'empty' | 'no_spend' | 'level1' | 'level2';

export interface ActivityDay {
  date: string; // YYYY-MM-DD
  level: ActivityLevel;
  is_today: boolean;
  is_no_spend_marked: boolean; // raw flag from daily_checkins
  is_no_spend_effective: boolean; // true only when no expense recorded
  no_spend_overridden: boolean; // true when marked Rp0 but later had expense
  transaction_count: number;
  expense_count: number;
  income_count: number;
  transfer_count: number;
  expense_total_idr: number;
  income_total_idr: number;
  event_count: number;
  completed_event_count: number;
  checkin_note?: string;
}

export interface ActivityGridResult {
  days: ActivityDay[]; // always 49 items, oldest -> today
  today: ActivityDay;
  active_streak: number;
  no_spend_count: number;
  active_days_count: number;
}

export interface BackupPayload {
  app: 'jadwal-uang';
  schemaVersion: 1;
  exportedAt: string;
  data: {
    schedule_events: ScheduleEvent[];
    daily_checkins: DailyCheckin[];
    categories: Category[];
    wallets: Wallet[];
    transactions: Transaction[];
    budgets: Budget[];
    settings: AppSettings[];
  };
}

export const SETTINGS_SINGLETON_ID = '00000000-0000-4000-8000-000000000001';
export const DEFAULT_TIMEZONE = 'Asia/Jakarta';
