import type {
  ActivityDay,
  ActivityGridResult,
  ActivityLevel,
  Budget,
  BudgetProgress,
  Category,
  CategorySummaryItem,
  DailyCheckin,
  MonthlySummary,
  ScheduleEvent,
  ScheduleOccurrence,
  Transaction,
  Wallet,
  WalletBalance,
} from './types';

// ---------- UUID Helper ----------

export function createUuid(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ---------- IDR Currency Helpers (Strict Integer Rupiah) ----------

export function assertIntegerIdr(value: number): number {
  if (!Number.isFinite(value)) {
    throw new Error('Nominal IDR tidak valid.');
  }
  return Math.round(value);
}

export function formatIDR(amountIdr: number, withPrefix = true): string {
  const rounded = Math.round(amountIdr);
  const abs = Math.abs(rounded);
  const formatted = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  }).format(abs);
  const sign = rounded < 0 ? '-' : '';
  return withPrefix ? `${sign}Rp${formatted}` : `${sign}${formatted}`;
}

export function formatIDRCompact(amountIdr: number): string {
  const rounded = Math.round(amountIdr);
  const abs = Math.abs(rounded);
  const sign = rounded < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}Rp${(abs / 1_000_000_000).toFixed(1).replace('.', ',')}M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp${(abs / 1_000_000).toFixed(1).replace('.', ',')}jt`;
  }
  if (abs >= 10_000) {
    return `${sign}Rp${Math.round(abs / 1_000)}rb`;
  }
  return formatIDR(rounded);
}

export function parseIDR(raw: string): number | null {
  const cleaned = raw.replace(/[^\d-]/g, '');
  if (!cleaned || cleaned === '-') return null;
  const num = Number.parseInt(cleaned, 10);
  if (!Number.isSafeInteger(num)) return null;
  return num;
}

// ---------- Date & Timezone Helpers (No external dependencies) ----------

export function getLocalDateString(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getLocalMonthString(date: Date, timeZone: string): string {
  return getLocalDateString(date, timeZone).slice(0, 7);
}

export function getLocalTimeString(isoUtc: string, timeZone: string): string {
  const d = new Date(isoUtc);
  if (Number.isNaN(d.getTime())) return '00:00';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hour === '24' ? '00' : hour}:${minute}`;
}

function getTimeZoneOffsetMs(utcMs: number, timeZone: string): number {
  const date = new Date(utcMs);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  const hour = map.hour === 24 ? 0 : map.hour;
  const asUtc = Date.UTC(map.year, map.month - 1, map.day, hour, map.minute, map.second);
  return asUtc - utcMs;
}

export function localDateTimeToUtcIso(dateStr: string, timeStr: string, timeZone: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = (timeStr || '09:00').split(':').map(Number);
  const guessUtc = Date.UTC(y, m - 1, d, hh, mm, 0);
  const offset1 = getTimeZoneOffsetMs(guessUtc, timeZone);
  const adjusted1 = guessUtc - offset1;
  const offset2 = getTimeZoneOffsetMs(adjusted1, timeZone);
  return new Date(guessUtc - offset2).toISOString();
}

export function parseDateStr(dateStr: string): { year: number; month: number; day: number } {
  const [year, month, day] = dateStr.split('-').map(Number);
  return { year, month, day };
}

export function formatDateParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDays(dateStr: string, delta: number): string {
  const { year, month, day } = parseDateStr(dateStr);
  const dt = new Date(Date.UTC(year, month - 1, day + delta));
  return formatDateParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addMonthsToDateStr(dateStr: string, months: number, anchorDay?: number): string {
  const { year, month, day } = parseDateStr(dateStr);
  const totalMonths = year * 12 + (month - 1) + months;
  const newYear = Math.floor(totalMonths / 12);
  const newMonth = (totalMonths % 12) + 1;
  const targetDay = anchorDay ?? day;
  const clampedDay = Math.min(targetDay, getDaysInMonth(newYear, newMonth));
  return formatDateParts(newYear, newMonth, clampedDay);
}

export function addYearsToDateStr(dateStr: string, years: number, anchorMonth?: number, anchorDay?: number): string {
  const { year, month, day } = parseDateStr(dateStr);
  const newYear = year + years;
  const targetMonth = anchorMonth ?? month;
  const targetDay = anchorDay ?? day;
  const clampedDay = Math.min(targetDay, getDaysInMonth(newYear, targetMonth));
  return formatDateParts(newYear, targetMonth, clampedDay);
}

export function addMonthsToMonthStr(monthStr: string, delta: number): string {
  const [year, month] = monthStr.split('-').map(Number);
  const total = year * 12 + (month - 1) + delta;
  const newYear = Math.floor(total / 12);
  const newMonth = (total % 12) + 1;
  return `${String(newYear).padStart(4, '0')}-${String(newMonth).padStart(2, '0')}`;
}

export function getMonthDateRange(monthStr: string): { start: string; end: string } {
  const [year, month] = monthStr.split('-').map(Number);
  const lastDay = getDaysInMonth(year, month);
  return {
    start: formatDateParts(year, month, 1),
    end: formatDateParts(year, month, lastDay),
  };
}

export function getWeekdayIndexMonStart(dateStr: string): number {
  const { year, month, day } = parseDateStr(dateStr);
  const jsDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay(); // 0=Sun..6=Sat
  return (jsDay + 6) % 7; // 0=Mon..6=Sun
}

export function formatDisplayDate(dateStr: string, style: 'short' | 'long' | 'dayMonth' = 'long'): string {
  const { year, month, day } = parseDateStr(dateStr);
  const dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (style === 'short') {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(dt);
  }
  if (style === 'dayMonth') {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
    }).format(dt);
  }
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

export function formatDisplayMonth(monthStr: string): string {
  const [year, month] = monthStr.split('-').map(Number);
  const dt = new Date(Date.UTC(year, month - 1, 15, 12, 0, 0));
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

export function daysBetween(startDateStr: string, endDateStr: string): number {
  const s = parseDateStr(startDateStr);
  const e = parseDateStr(endDateStr);
  const msPerDay = 86_400_000;
  const sUtc = Date.UTC(s.year, s.month - 1, s.day);
  const eUtc = Date.UTC(e.year, e.month - 1, e.day);
  return Math.round((eUtc - sUtc) / msPerDay);
}

// ---------- Wallet Balance Calculation ----------

export function calculateWalletBalances(
  wallets: Wallet[],
  transactions: Transaction[],
): WalletBalance[] {
  const stats = new Map<
    string,
    { income: number; expense: number; transferIn: number; transferOut: number }
  >();

  for (const w of wallets) {
    stats.set(w.id, { income: 0, expense: 0, transferIn: 0, transferOut: 0 });
  }

  for (const tx of transactions) {
    const amount = Math.round(tx.amount_idr);
    if (tx.kind === 'income') {
      const s = stats.get(tx.wallet_id);
      if (s) s.income += amount;
    } else if (tx.kind === 'expense') {
      const s = stats.get(tx.wallet_id);
      if (s) s.expense += amount;
    } else if (tx.kind === 'transfer') {
      const from = stats.get(tx.wallet_id);
      if (from) from.transferOut += amount;
      if (tx.to_wallet_id) {
        const to = stats.get(tx.to_wallet_id);
        if (to) to.transferIn += amount;
      }
    }
  }

  return wallets.map((wallet) => {
    const s = stats.get(wallet.id) ?? { income: 0, expense: 0, transferIn: 0, transferOut: 0 };
    const initial = Math.round(wallet.initial_balance_idr);
    const balance = initial + s.income - s.expense + s.transferIn - s.transferOut;
    return {
      wallet,
      balance_idr: balance,
      total_income_idr: s.income,
      total_expense_idr: s.expense,
      total_transfer_in_idr: s.transferIn,
      total_transfer_out_idr: s.transferOut,
    };
  });
}

// ---------- Budget Resolution (Effective Month, No Rollover) ----------

export function resolveActiveBudgetsForMonth(budgets: Budget[], targetMonth: string): {
  totalBudget: Budget | null;
  categoryBudgets: Map<string, Budget>;
} {
  let totalBudget: Budget | null = null;
  const categoryBudgets = new Map<string, Budget>();

  const candidates = budgets.filter((b) => b.effective_month <= targetMonth);
  candidates.sort((a, b) => {
    if (a.effective_month !== b.effective_month) {
      return a.effective_month.localeCompare(b.effective_month);
    }
    return a.updated_at.localeCompare(b.updated_at);
  });

  for (const b of candidates) {
    if (b.category_id === null) {
      totalBudget = b;
    } else {
      categoryBudgets.set(b.category_id, b);
    }
  }

  return { totalBudget, categoryBudgets };
}

// ---------- Monthly Finance Summary (Transfers Excluded from Income/Expense) ----------

export function calculateMonthlySummary(
  month: string,
  transactions: Transaction[],
  categories: Category[],
  budgets: Budget[],
): MonthlySummary {
  const catMap = new Map(categories.map((c) => [c.id, c]));

  let incomeIdr = 0;
  let expenseIdr = 0;
  let transferTotalIdr = 0;
  let txCount = 0;

  const expenseGroups = new Map<string, CategorySummaryItem>();
  const incomeGroups = new Map<string, CategorySummaryItem>();

  for (const tx of transactions) {
    if (tx.local_month !== month) continue;
    txCount += 1;
    const amount = Math.round(tx.amount_idr);

    if (tx.kind === 'transfer') {
      transferTotalIdr += amount;
      continue;
    }

    const cat = tx.category_id ? catMap.get(tx.category_id) : undefined;
    const key = tx.category_id ?? '__uncategorized__';
    const label = cat?.name ?? 'Lainnya';
    const color = cat?.color ?? '#8b949e';

    if (tx.kind === 'expense') {
      expenseIdr += amount;
      const existing = expenseGroups.get(key) ?? {
        category_id: tx.category_id ?? null,
        name: label,
        color,
        amount_idr: 0,
        count: 0,
      };
      existing.amount_idr += amount;
      existing.count += 1;
      expenseGroups.set(key, existing);
    } else if (tx.kind === 'income') {
      incomeIdr += amount;
      const existing = incomeGroups.get(key) ?? {
        category_id: tx.category_id ?? null,
        name: label,
        color,
        amount_idr: 0,
        count: 0,
      };
      existing.amount_idr += amount;
      existing.count += 1;
      incomeGroups.set(key, existing);
    }
  }

  const expenseByCategory = Array.from(expenseGroups.values()).sort(
    (a, b) => b.amount_idr - a.amount_idr,
  );
  const incomeByCategory = Array.from(incomeGroups.values()).sort(
    (a, b) => b.amount_idr - a.amount_idr,
  );

  const { totalBudget, categoryBudgets } = resolveActiveBudgetsForMonth(budgets, month);

  const buildProgress = (budget: Budget, spent: number, name: string, color: string): BudgetProgress => {
    const limit = Math.round(budget.amount_idr);
    const remaining = limit - spent;
    const percent = limit > 0 ? Math.round((spent / limit) * 100) : spent > 0 ? 100 : 0;
    return {
      budget,
      category_name: name,
      category_color: color,
      spent_idr: spent,
      remaining_idr: remaining,
      percent,
      over_budget: spent > limit,
    };
  };

  const totalBudgetProgress = totalBudget
    ? buildProgress(totalBudget, expenseIdr, 'Total Bulanan', '#58a6ff')
    : null;

  const categoryBudgetProgress: BudgetProgress[] = [];
  for (const [catId, budget] of categoryBudgets.entries()) {
    const cat = catMap.get(catId);
    const spent = expenseGroups.get(catId)?.amount_idr ?? 0;
    categoryBudgetProgress.push(
      buildProgress(budget, spent, cat?.name ?? 'Kategori', cat?.color ?? '#8b949e'),
    );
  }
  categoryBudgetProgress.sort((a, b) => b.percent - a.percent);

  return {
    month,
    income_idr: incomeIdr,
    expense_idr: expenseIdr,
    net_idr: incomeIdr - expenseIdr,
    transfer_total_idr: transferTotalIdr,
    transaction_count: txCount,
    expense_by_category: expenseByCategory,
    income_by_category: incomeByCategory,
    total_budget: totalBudgetProgress,
    category_budgets: categoryBudgetProgress,
  };
}

// ---------- Recurring Schedule Occurrence Generator ----------

export function expandScheduleEvents(
  events: ScheduleEvent[],
  rangeStart: string,
  rangeEnd: string,
  displayTimeZone?: string,
): ScheduleOccurrence[] {
  const occurrences: ScheduleOccurrence[] = [];

  for (const event of events) {
    const tz = displayTimeZone ?? event.timezone;
    const startTime = event.all_day ? null : getLocalTimeString(event.start_utc, tz);
    const endTime = !event.all_day && event.end_utc ? getLocalTimeString(event.end_utc, tz) : null;
    const freq = event.recurrence?.freq ?? 'none';

    const pushOccurrence = (date: string, completed: boolean, isRecurring: boolean, isOverride: boolean) => {
      occurrences.push({
        occurrence_key: `${event.id}:${date}`,
        event_id: event.id,
        source_event: event,
        date,
        title: event.title,
        notes: event.notes,
        all_day: event.all_day,
        start_time: startTime,
        end_time: endTime,
        timezone: event.timezone,
        category_id: event.category_id,
        color: event.color,
        is_recurring: isRecurring,
        is_override: isOverride,
        completed,
      });
    };

    if (freq === 'none') {
      if (event.local_date >= rangeStart && event.local_date <= rangeEnd) {
        pushOccurrence(event.local_date, event.completed, false, Boolean(event.parent_event_id));
      }
      continue;
    }

    const interval = Math.max(1, Math.round(event.recurrence.interval ?? 1));
    const until = event.recurrence.until && event.recurrence.until < rangeEnd
      ? event.recurrence.until
      : rangeEnd;

    if (event.local_date > until) continue;

    const excludedSet = new Set(event.excluded_dates ?? []);
    const completedSet = new Set(event.completed_dates ?? []);
    const anchor = parseDateStr(event.local_date);

    let cursor = event.local_date;
    let step = 0;
    const maxSteps = 2000;

    while (cursor <= until && step < maxSteps) {
      if (cursor >= rangeStart && !excludedSet.has(cursor)) {
        pushOccurrence(cursor, completedSet.has(cursor), true, false);
      }
      step += 1;
      if (freq === 'daily') {
        cursor = addDays(event.local_date, step * interval);
      } else if (freq === 'weekly') {
        cursor = addDays(event.local_date, step * interval * 7);
      } else if (freq === 'monthly') {
        cursor = addMonthsToDateStr(event.local_date, step * interval, anchor.day);
      } else if (freq === 'yearly') {
        cursor = addYearsToDateStr(event.local_date, step * interval, anchor.month, anchor.day);
      } else {
        break;
      }
    }
  }

  occurrences.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.all_day !== b.all_day) return a.all_day ? -1 : 1;
    if ((a.start_time ?? '') !== (b.start_time ?? '')) {
      return (a.start_time ?? '').localeCompare(b.start_time ?? '');
    }
    return a.title.localeCompare(b.title);
  });

  return occurrences;
}

// ---------- 7x7 Activity Grid (Last 49 Days, GitHub-Style + Rp0 Teal) ----------

export function buildActivityGrid(
  todayDateStr: string,
  transactions: Transaction[],
  events: ScheduleEvent[],
  checkins: DailyCheckin[],
  timeZone?: string,
): ActivityGridResult {
  const startDateStr = addDays(todayDateStr, -48); // 49 days inclusive

  const txByDate = new Map<
    string,
    { txCount: number; expenseCount: number; incomeCount: number; transferCount: number; expenseTotal: number; incomeTotal: number }
  >();

  for (const tx of transactions) {
    if (tx.local_date < startDateStr || tx.local_date > todayDateStr) continue;
    const entry = txByDate.get(tx.local_date) ?? {
      txCount: 0,
      expenseCount: 0,
      incomeCount: 0,
      transferCount: 0,
      expenseTotal: 0,
      incomeTotal: 0,
    };
    entry.txCount += 1;
    const amount = Math.round(tx.amount_idr);
    if (tx.kind === 'expense') {
      entry.expenseCount += 1;
      entry.expenseTotal += amount;
    } else if (tx.kind === 'income') {
      entry.incomeCount += 1;
      entry.incomeTotal += amount;
    } else {
      entry.transferCount += 1;
    }
    txByDate.set(tx.local_date, entry);
  }

  const occurrences = expandScheduleEvents(events, startDateStr, todayDateStr, timeZone);
  const eventsByDate = new Map<string, { total: number; completed: number }>();
  for (const occ of occurrences) {
    const entry = eventsByDate.get(occ.date) ?? { total: 0, completed: 0 };
    entry.total += 1;
    if (occ.completed) entry.completed += 1;
    eventsByDate.set(occ.date, entry);
  }

  const checkinByDate = new Map<string, DailyCheckin>();
  for (const c of checkins) {
    checkinByDate.set(c.date, c);
  }

  const days: ActivityDay[] = [];
  let noSpendCount = 0;
  let activeDaysCount = 0;

  for (let i = 0; i < 49; i += 1) {
    const date = addDays(startDateStr, i);
    const tx = txByDate.get(date) ?? {
      txCount: 0,
      expenseCount: 0,
      incomeCount: 0,
      transferCount: 0,
      expenseTotal: 0,
      incomeTotal: 0,
    };
    const ev = eventsByDate.get(date) ?? { total: 0, completed: 0 };
    const checkin = checkinByDate.get(date);

    const hasMoneyActivity = tx.txCount > 0;
    const hasExpense = tx.expenseCount > 0;
    const hasCompletedSchedule = ev.completed > 0;
    const isNoSpendMarked = Boolean(checkin?.is_no_spend);
    const noSpendOverridden = isNoSpendMarked && hasExpense;
    const isNoSpendEffective = isNoSpendMarked && !hasExpense;

    let level: ActivityLevel = 'empty';

    if (hasExpense) {
      // Expense automatically overrides Rp0 (No Spend Day) -> turns green
      if (hasCompletedSchedule || tx.txCount + ev.completed >= 4) {
        level = 'level2';
      } else {
        level = 'level1';
      }
    } else if (isNoSpendEffective) {
      // Conscious Rp0 check-in stays distinct Teal even if schedule items are checked off
      level = 'no_spend';
    } else if (hasMoneyActivity && hasCompletedSchedule) {
      level = 'level2';
    } else if (tx.txCount + ev.completed >= 4) {
      level = 'level2';
    } else if (hasMoneyActivity || hasCompletedSchedule) {
      level = 'level1';
    } else {
      level = 'empty';
    }

    if (level === 'no_spend') noSpendCount += 1;
    if (level !== 'empty') activeDaysCount += 1;

    days.push({
      date,
      level,
      is_today: date === todayDateStr,
      is_no_spend_marked: isNoSpendMarked,
      is_no_spend_effective: isNoSpendEffective,
      no_spend_overridden: noSpendOverridden,
      transaction_count: tx.txCount,
      expense_count: tx.expenseCount,
      income_count: tx.incomeCount,
      transfer_count: tx.transferCount,
      expense_total_idr: tx.expenseTotal,
      income_total_idr: tx.incomeTotal,
      event_count: ev.total,
      completed_event_count: ev.completed,
      checkin_note: checkin?.note,
    });
  }

  // Active streak counting backward from today (or yesterday if today is still empty)
  let streak = 0;
  let idx = days.length - 1;
  if (days[idx].level === 'empty') {
    idx -= 1;
  }
  while (idx >= 0 && days[idx].level !== 'empty') {
    streak += 1;
    idx -= 1;
  }

  return {
    days,
    today: days[days.length - 1],
    active_streak: streak,
    no_spend_count: noSpendCount,
    active_days_count: activeDaysCount,
  };
}

// ---------- Backup Reminder ----------

export function isBackupReminderDue(
  lastBackupAt: string | null | undefined,
  reminderDays: number,
  now: Date = new Date(),
  hasAnyData = false,
): boolean {
  if (!hasAnyData) return false;
  if (reminderDays <= 0) return false;
  if (!lastBackupAt) return true;
  const last = new Date(lastBackupAt).getTime();
  if (Number.isNaN(last)) return true;
  const elapsedDays = (now.getTime() - last) / 86_400_000;
  return elapsedDays >= reminderDays;
}
