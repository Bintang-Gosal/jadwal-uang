import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Flame,
  Calendar as CalendarIcon,
  Plus,
  Repeat,
  ShieldAlert,
  Sparkles,
  Wallet,
  X,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
} from 'lucide-react';
import { useAppData } from '../context/DataContext';
import { toggleScheduleOccurrenceCompleted, upsertDailyCheckin } from '../db';
import {
  buildActivityGrid,
  calculateMonthlySummary,
  expandScheduleEvents,
  formatDisplayDate,
  formatIDR,
  formatIDRCompact,
  isBackupReminderDue,
} from '../domain';
import type { ActivityDay, ScheduleOccurrence, Transaction, TransactionKind } from '../types';
import { CategoryIcon } from '../components/Icons';

interface TodayPageProps {
  onOpenTxModal: (opts: { kind?: TransactionKind; date?: string; editing?: Transaction | null }) => void;
  onOpenEventModal: (opts: { date?: string; editing?: ScheduleOccurrence | null }) => void;
}

const LEVEL_META: Record<ActivityDay['level'], { label: string; badgeClass: string }> = {
  empty: { label: 'Kosong (Belum Diisi)', badgeClass: 'badge' },
  no_spend: { label: 'Tercatat Rp0 (No Spend)', badgeClass: 'badge badge-teal' },
  level1: { label: 'Aktif Ringan', badgeClass: 'badge badge-green' },
  level2: { label: 'Aktif Lengkap', badgeClass: 'badge badge-green' },
};

export function TodayPage({ onOpenTxModal, onOpenEventModal }: TodayPageProps) {
  const {
    settings,
    todayStr,
    currentMonthStr,
    scheduleEvents,
    dailyCheckins,
    categories,
    wallets,
    transactions,
    budgets,
    showToast,
  } = useAppData();

  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const prevTodayRef = useRef(todayStr);

  useEffect(() => {
    const prevToday = prevTodayRef.current;
    if (prevToday !== todayStr) {
      prevTodayRef.current = todayStr;
      setSelectedDate((current) => (current === prevToday ? todayStr : current));
    }
  }, [todayStr]);

  const grid = useMemo(
    () => buildActivityGrid(todayStr, transactions, scheduleEvents, dailyCheckins, settings.timezone),
    [todayStr, transactions, scheduleEvents, dailyCheckins, settings.timezone],
  );

  const monthly = useMemo(
    () => calculateMonthlySummary(currentMonthStr, transactions, categories, budgets),
    [currentMonthStr, transactions, categories, budgets],
  );

  const todayOccurrences = useMemo(
    () => expandScheduleEvents(scheduleEvents, todayStr, todayStr, settings.timezone),
    [scheduleEvents, todayStr, settings.timezone],
  );

  const todayTransactions = useMemo(
    () =>
      transactions
        .filter((t) => t.local_date === todayStr)
        .sort((a, b) => b.occurred_at_utc.localeCompare(a.occurred_at_utc)),
    [transactions, todayStr],
  );

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const walletMap = useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets]);

  const selectedDay = useMemo(
    () => grid.days.find((d) => d.date === selectedDate) ?? grid.today,
    [grid, selectedDate],
  );

  const hasAnyData = transactions.length > 0 || scheduleEvents.length > 0 || dailyCheckins.length > 0;
  const backupDue = isBackupReminderDue(
    settings.last_backup_at,
    settings.backup_reminder_days,
    new Date(),
    hasAnyData,
  );

  const todayExpenseTotal = grid.today.expense_total_idr;
  const todayHasExpense = grid.today.expense_count > 0;
  const todayNoSpendActive = grid.today.is_no_spend_effective;

  const handleToggleNoSpend = async (date: string, day: ActivityDay) => {
    if (day.expense_count > 0) {
      showToast('Sudah ada pengeluaran di hari ini — status Rp0 otomatis diabaikan.', 'info');
      return;
    }
    const next = !day.is_no_spend_marked;
    await upsertDailyCheckin(date, next);
    showToast(
      next
        ? `Hari ${date === todayStr ? 'ini' : formatDisplayDate(date, 'dayMonth')} ditandai Rp0 (No Spend Day).`
        : 'Tanda Rp0 dibatalkan.',
      next ? 'teal' : 'info',
    );
  };

  const handleToggleEvent = async (occ: ScheduleOccurrence) => {
    await toggleScheduleOccurrenceCompleted(occ.source_event, occ.date);
  };

  const completedCount = todayOccurrences.filter((o) => o.completed).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Date Greeting & Streak */}
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 19, fontWeight: 600, letterSpacing: '-0.02em' }}>
            Hari Ini
          </h1>
          <div className="text-muted" style={{ fontSize: 12.5 }}>
            {formatDisplayDate(todayStr, 'long')} · {settings.timezone}
          </div>
        </div>
        <div className="row-center" style={{ gap: 6 }}>
          <span className="badge badge-green mono-num" title="Streak hari aktif beruntun (termasuk Rp0)">
            <Flame size={12} /> {grid.active_streak} hari
          </span>
          <span className="badge badge-teal mono-num" title="Total No Spend Day dalam 49 hari terakhir">
            Rp0: {grid.no_spend_count}
          </span>
        </div>
      </div>

      {/* Backup Reminder Banner */}
      {backupDue ? (
        <div className="alert alert-amber">
          <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 600 }}>Pengingat Backup Lokal</div>
            <div style={{ fontSize: 12, opacity: 0.9 }}>
              {settings.last_backup_at
                ? `Backup terakhir lebih dari ${settings.backup_reminder_days} hari lalu.`
                : 'Anda belum pernah mengunduh file backup JSON.'}
            </div>
          </div>
          <Link to="/pengaturan" className="btn btn-sm">
            Backup
          </Link>
        </div>
      ) : null}

      {/* KPI Row */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <Wallet size={12} /> Pengeluaran Hari Ini
          </div>
          <div className="kpi-value mono-num" style={{ color: todayExpenseTotal > 0 ? '#ff7b72' : '#56d4dd' }}>
            {formatIDR(todayExpenseTotal)}
          </div>
          <div className="kpi-sub mono-num">
            {todayExpenseTotal === 0
              ? todayNoSpendActive
                ? 'Ditandai No Spend Day'
                : 'Belum ada pengeluaran'
              : `${grid.today.expense_count} transaksi keluar`}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            <CalendarIcon size={12} />{' '}
            {monthly.total_budget ? 'Sisa Anggaran Bulan' : 'Pengeluaran Bulan Ini'}
          </div>
          {monthly.total_budget ? (
            <>
              <div
                className="kpi-value mono-num"
                style={{ color: monthly.total_budget.over_budget ? '#ff7b72' : '#56d364' }}
              >
                {formatIDRCompact(monthly.total_budget.remaining_idr)}
              </div>
              <div className="progress-track" style={{ marginTop: 2 }}>
                <div
                  className="progress-fill"
                  style={{
                    width: `${Math.min(100, monthly.total_budget.percent)}%`,
                    background: monthly.total_budget.over_budget
                      ? '#f85149'
                      : monthly.total_budget.percent >= 80
                        ? '#d29922'
                        : '#39d353',
                  }}
                />
              </div>
              <div className="kpi-sub mono-num">
                {formatIDRCompact(monthly.expense_idr)} / {formatIDRCompact(monthly.total_budget.budget.amount_idr)} ({monthly.total_budget.percent}%)
              </div>
            </>
          ) : (
            <>
              <div className="kpi-value mono-num">{formatIDR(monthly.expense_idr)}</div>
              <div className="kpi-sub">
                <Link to="/uang" style={{ color: 'var(--accent-blue)' }}>
                  Atur anggaran →
                </Link>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Quick Rp0 Check-In Button */}
      <button
        type="button"
        className={`btn btn-block ${
          todayHasExpense ? '' : todayNoSpendActive ? 'btn-teal' : 'btn-teal-outline'
        }`}
        style={{ padding: '10px 14px', fontWeight: 600 }}
        onClick={() => handleToggleNoSpend(todayStr, grid.today)}
      >
        <Sparkles size={15} />
        {todayHasExpense
          ? 'Pengeluaran hari ini sudah tercatat (Rp0 diabaikan)'
          : todayNoSpendActive
            ? 'Tercatat Rp0 — Sudah Cek Hari Ini ✓'
            : 'Hari ini Rp0 / Sudah cek'}
      </button>

      {/* 7x7 Activity Grid Card (GitHub Dark Style) */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            Grid Keaktifan 7×7
          </h2>
          <span className="text-muted mono-num" style={{ fontSize: 11 }}>
            {grid.active_days_count}/49 hari aktif
          </span>
        </div>
        <div className="card-body activity-grid-wrap">
          <div className="activity-grid" role="grid" aria-label="Grid keaktifan 49 hari terakhir">
            {grid.days.map((day) => {
              const dayNum = Number(day.date.slice(8, 10));
              const isSelected = day.date === selectedDate;
              return (
                <button
                  key={day.date}
                  type="button"
                  role="gridcell"
                  aria-label={`${day.date}: ${LEVEL_META[day.level].label}`}
                  title={`${day.date} • ${LEVEL_META[day.level].label}`}
                  className={`activity-cell level-${day.level} ${day.is_today ? 'is-today' : ''} ${
                    isSelected ? 'is-selected' : ''
                  }`}
                  onClick={() => setSelectedDate(day.date)}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>

          <div className="grid-legend">
            <span className="legend-item">
              <span
                className="legend-swatch"
                style={{ background: 'var(--grid-empty)', borderColor: 'var(--grid-empty-border)' }}
              />
              Kosong
            </span>
            <span className="legend-item">
              <span
                className="legend-swatch"
                style={{ background: 'var(--grid-no-spend)', borderColor: 'var(--grid-no-spend-border)' }}
              />
              Rp0
            </span>
            <span className="legend-item">
              <span
                className="legend-swatch"
                style={{ background: 'var(--grid-level1)', borderColor: 'var(--grid-level1-border)' }}
              />
              Aktif 1
            </span>
            <span className="legend-item">
              <span
                className="legend-swatch"
                style={{ background: 'var(--grid-level2)', borderColor: 'var(--grid-level2-border)' }}
              />
              Aktif 2
            </span>
          </div>

          {/* Selected Day Detail Panel */}
          <div
            style={{
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border-default)',
              borderRadius: 'var(--radius-sm)',
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>
                  {formatDisplayDate(selectedDay.date, 'long')}
                  {selectedDay.is_today ? (
                    <span className="badge badge-blue" style={{ marginLeft: 6 }}>
                      Hari Ini
                    </span>
                  ) : null}
                </div>
              </div>
              <span className={LEVEL_META[selectedDay.level].badgeClass}>
                {LEVEL_META[selectedDay.level].label}
              </span>
            </div>

            {selectedDay.no_spend_overridden ? (
              <div className="text-muted" style={{ fontSize: 11.5 }}>
                Catatan: Hari ini sempat ditandai Rp0, namun otomatis berubah hijau karena ada pengeluaran.
              </div>
            ) : null}

            <div className="kpi-grid-3">
              <div style={{ background: 'var(--bg-surface)', padding: 8, borderRadius: 6, border: '1px solid var(--border-muted)' }}>
                <div className="text-muted" style={{ fontSize: 10.5 }}>Transaksi</div>
                <div className="mono-num" style={{ fontWeight: 600, fontSize: 13.5 }}>
                  {selectedDay.transaction_count}
                </div>
              </div>
              <div style={{ background: 'var(--bg-surface)', padding: 8, borderRadius: 6, border: '1px solid var(--border-muted)' }}>
                <div className="text-muted" style={{ fontSize: 10.5 }}>Pengeluaran</div>
                <div className="mono-num" style={{ fontWeight: 600, fontSize: 12.5, color: selectedDay.expense_total_idr > 0 ? '#ff7b72' : 'var(--fg-default)' }}>
                  {formatIDRCompact(selectedDay.expense_total_idr)}
                </div>
              </div>
              <div style={{ background: 'var(--bg-surface)', padding: 8, borderRadius: 6, border: '1px solid var(--border-muted)' }}>
                <div className="text-muted" style={{ fontSize: 10.5 }}>Checklist</div>
                <div className="mono-num" style={{ fontWeight: 600, fontSize: 13.5, color: selectedDay.completed_event_count > 0 ? '#56d364' : 'var(--fg-default)' }}>
                  {selectedDay.completed_event_count}/{selectedDay.event_count}
                </div>
              </div>
            </div>

            <div className="row-center" style={{ flexWrap: 'wrap', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => onOpenTxModal({ kind: 'expense', date: selectedDay.date })}
              >
                <Plus size={13} /> Pengeluaran
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onOpenEventModal({ date: selectedDay.date })}
              >
                <Plus size={13} /> Jadwal
              </button>
              {selectedDay.expense_count === 0 ? (
                <button
                  type="button"
                  className={`btn btn-sm ${selectedDay.is_no_spend_effective ? 'btn-teal' : 'btn-teal-outline'}`}
                  onClick={() => handleToggleNoSpend(selectedDay.date, selectedDay)}
                >
                  {selectedDay.is_no_spend_effective ? (
                    <>
                      <X size={13} /> Batal Rp0
                    </>
                  ) : (
                    <>
                      <Check size={13} /> Tandai Rp0
                    </>
                  )}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* Today's Agenda & Checklist */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <CalendarIcon size={14} /> Agenda & Checklist Hari Ini
          </h2>
          <div className="row-center" style={{ gap: 8 }}>
            <span className="text-muted mono-num" style={{ fontSize: 11.5 }}>
              {completedCount}/{todayOccurrences.length}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onOpenEventModal({ date: todayStr })}
            >
              <Plus size={13} /> Tambah
            </button>
          </div>
        </div>
        {todayOccurrences.length === 0 ? (
          <div className="empty-state">
            <CalendarIcon size={22} className="text-subtle" />
            <div className="empty-state-title">Belum ada agenda hari ini</div>
            <div className="empty-state-desc">
              Tambahkan jadwal sekali atau berulang, lalu centang saat selesai untuk mengisi grid keaktifan.
            </div>
          </div>
        ) : (
          <div className="list-group">
            {todayOccurrences.map((occ) => {
              const cat = occ.category_id ? catMap.get(occ.category_id) : undefined;
              return (
                <div key={occ.occurrence_key} className="list-row">
                  <button
                    type="button"
                    className={`check-circle ${occ.completed ? 'checked' : ''}`}
                    aria-label={occ.completed ? 'Batalkan selesai' : 'Tandai selesai'}
                    onClick={() => handleToggleEvent(occ)}
                  >
                    {occ.completed ? <Check size={13} strokeWidth={3} /> : null}
                  </button>
                  <div
                    className="list-row-text list-row-clickable"
                    onClick={() => onOpenEventModal({ editing: occ })}
                    style={{ cursor: 'pointer' }}
                  >
                    <div className={`list-row-title ${occ.completed ? 'done' : ''}`}>
                      {occ.title}
                    </div>
                    <div className="list-row-meta">
                      <span className="mono-num">
                        {occ.all_day
                          ? 'Sepanjang hari'
                          : occ.end_time
                            ? `${occ.start_time}–${occ.end_time}`
                            : occ.start_time}
                      </span>
                      {cat ? (
                        <span style={{ color: cat.color }}>• {cat.name}</span>
                      ) : null}
                      {occ.is_recurring ? (
                        <span className="row-center" style={{ gap: 3 }}>
                          <Repeat size={10} /> Berulang
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Today's Transactions */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Wallet size={14} /> Transaksi Hari Ini
          </h2>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onOpenTxModal({ kind: 'expense', date: todayStr })}
          >
            <Plus size={13} /> Catat
          </button>
        </div>
        {todayTransactions.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-title">Belum ada catatan uang hari ini</div>
            <div className="empty-state-desc">
              Jika memang tidak ada pengeluaran hari ini, tekan tombol <strong>Hari ini Rp0 / Sudah cek</strong> di atas.
            </div>
          </div>
        ) : (
          <div className="list-group">
            {todayTransactions.map((tx) => {
              const cat = tx.category_id ? catMap.get(tx.category_id) : undefined;
              const fromWallet = walletMap.get(tx.wallet_id);
              const toWallet = tx.to_wallet_id ? walletMap.get(tx.to_wallet_id) : undefined;
              const iconColor =
                tx.kind === 'transfer' ? '#58a6ff' : cat?.color ?? (tx.kind === 'income' ? '#39d353' : '#f85149');
              return (
                <div
                  key={tx.id}
                  className="list-row list-row-clickable"
                  onClick={() => onOpenTxModal({ editing: tx })}
                >
                  <div className="list-row-main">
                    <div className="icon-dot" style={{ background: `${iconColor}1f`, color: iconColor }}>
                      {tx.kind === 'transfer' ? (
                        <ArrowLeftRight size={15} />
                      ) : cat ? (
                        <CategoryIcon name={cat.icon} size={15} color={iconColor} />
                      ) : tx.kind === 'income' ? (
                        <ArrowDownLeft size={15} />
                      ) : (
                        <ArrowUpRight size={15} />
                      )}
                    </div>
                    <div className="list-row-text">
                      <div className="list-row-title">
                        {tx.kind === 'transfer'
                          ? `Transfer: ${fromWallet?.name ?? '?'} → ${toWallet?.name ?? '?'}`
                          : tx.notes || cat?.name || (tx.kind === 'income' ? 'Pemasukan' : 'Pengeluaran')}
                      </div>
                      <div className="list-row-meta">
                        <span>{tx.kind === 'transfer' ? 'Transfer internal' : cat?.name ?? 'Tanpa kategori'}</span>
                        <span>• {fromWallet?.name ?? 'Dompet'}</span>
                      </div>
                    </div>
                  </div>
                  <div
                    className={`mono-num ${
                      tx.kind === 'income'
                        ? 'amount-positive'
                        : tx.kind === 'expense'
                          ? 'amount-negative'
                          : 'amount-transfer'
                    }`}
                  >
                    {tx.kind === 'income' ? '+' : tx.kind === 'expense' ? '-' : ''}
                    {formatIDR(tx.amount_idr)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
