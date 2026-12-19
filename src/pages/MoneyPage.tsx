import { useMemo, useState } from 'react';
import {
  Archive,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wallet as WalletIcon,
} from 'lucide-react';
import { useAppData } from '../context/DataContext';
import { deleteBudget, saveBudget, saveWallet, setWalletArchived } from '../db';
import {
  addMonthsToMonthStr,
  calculateMonthlySummary,
  calculateWalletBalances,
  formatDisplayDate,
  formatDisplayMonth,
  formatIDR,
  formatIDRCompact,
  getLocalTimeString,
  parseIDR,
} from '../domain';
import type { Budget, Transaction, TransactionKind, Wallet, WalletKind } from '../types';
import { CategoryIcon, WALLET_KIND_LABEL, WalletKindIcon } from '../components/Icons';
import { Modal } from '../components/Modal';

interface MoneyPageProps {
  onOpenTxModal: (opts: { kind?: TransactionKind; date?: string; editing?: Transaction | null }) => void;
}

type MoneyTab = 'summary' | 'transactions' | 'wallets' | 'budgets';

export function MoneyPage({ onOpenTxModal }: MoneyPageProps) {
  const { wallets, categories, transactions, budgets, currentMonthStr, showToast } = useAppData();

  const [tab, setTab] = useState<MoneyTab>('summary');
  const [activeMonth, setActiveMonth] = useState<string>(currentMonthStr);

  // Filters for Transaksi tab
  const [filterKind, setFilterKind] = useState<'all' | TransactionKind>('all');
  const [filterWallet, setFilterWallet] = useState<string>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Wallet Modal state
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState<Wallet | null>(null);
  const [walletName, setWalletName] = useState('');
  const [walletKind, setWalletKind] = useState<WalletKind>('cash');
  const [walletInitBalance, setWalletInitBalance] = useState('0');

  // Budget Modal state
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<Budget | null>(null);
  const [budgetCategoryId, setBudgetCategoryId] = useState<string>('__total__');
  const [budgetAmountRaw, setBudgetAmountRaw] = useState('');
  const [budgetEffectiveMonth, setBudgetEffectiveMonth] = useState<string>(currentMonthStr);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const walletMap = useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets]);

  const walletBalances = useMemo(
    () => calculateWalletBalances(wallets, transactions),
    [wallets, transactions],
  );

  const totalAssets = useMemo(
    () =>
      walletBalances
        .filter((wb) => !wb.wallet.archived)
        .reduce((sum, wb) => sum + wb.balance_idr, 0),
    [walletBalances],
  );

  const monthly = useMemo(
    () => calculateMonthlySummary(activeMonth, transactions, categories, budgets),
    [activeMonth, transactions, categories, budgets],
  );

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (tx.local_month !== activeMonth) return false;
        if (filterKind !== 'all' && tx.kind !== filterKind) return false;
        if (filterWallet !== 'all' && tx.wallet_id !== filterWallet && tx.to_wallet_id !== filterWallet) {
          return false;
        }
        if (filterCategory !== 'all' && tx.category_id !== filterCategory) return false;
        if (q) {
          const catName = tx.category_id ? (catMap.get(tx.category_id)?.name ?? '').toLowerCase() : '';
          const wName = (walletMap.get(tx.wallet_id)?.name ?? '').toLowerCase();
          const note = (tx.notes ?? '').toLowerCase();
          if (!catName.includes(q) && !wName.includes(q) && !note.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.local_date !== b.local_date) return b.local_date.localeCompare(a.local_date);
        return b.occurred_at_utc.localeCompare(a.occurred_at_utc);
      });
  }, [transactions, activeMonth, filterKind, filterWallet, filterCategory, searchQuery, catMap, walletMap]);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.kind === 'expense' && !c.archived),
    [categories],
  );

  const openAddWallet = () => {
    setEditingWallet(null);
    setWalletName('');
    setWalletKind('cash');
    setWalletInitBalance('0');
    setWalletModalOpen(true);
  };

  const openEditWallet = (w: Wallet) => {
    setEditingWallet(w);
    setWalletName(w.name);
    setWalletKind(w.kind);
    setWalletInitBalance(String(Math.round(w.initial_balance_idr)));
    setWalletModalOpen(true);
  };

  const handleSaveWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = walletName.trim();
    if (!name) {
      showToast('Nama dompet wajib diisi.', 'error');
      return;
    }
    const parsed = parseIDR(walletInitBalance);
    if (parsed === null) {
      showToast('Saldo awal harus berupa angka IDR bulat.', 'error');
      return;
    }
    await saveWallet({
      id: editingWallet?.id,
      name,
      kind: walletKind,
      initial_balance_idr: parsed,
    });
    showToast(editingWallet ? 'Dompet diperbarui.' : 'Dompet ditambahkan.', 'success');
    setWalletModalOpen(false);
  };

  const openAddBudget = (catId: string | null = null) => {
    setEditingBudget(null);
    setBudgetCategoryId(catId ?? '__total__');
    setBudgetAmountRaw('');
    setBudgetEffectiveMonth(activeMonth);
    setBudgetModalOpen(true);
  };

  const openEditBudget = (b: Budget) => {
    setEditingBudget(b);
    setBudgetCategoryId(b.category_id ?? '__total__');
    setBudgetAmountRaw(String(Math.round(b.amount_idr)));
    setBudgetEffectiveMonth(activeMonth);
    setBudgetModalOpen(true);
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseIDR(budgetAmountRaw);
    if (parsed === null || parsed < 0) {
      showToast('Masukkan nominal anggaran IDR bulat (>= 0).', 'error');
      return;
    }
    await saveBudget({
      category_id: budgetCategoryId === '__total__' ? null : budgetCategoryId,
      amount_idr: parsed,
      effective_month: budgetEffectiveMonth,
    });
    showToast(`Anggaran berlaku mulai ${formatDisplayMonth(budgetEffectiveMonth)}.`, 'success');
    setBudgetModalOpen(false);
  };

  const handleDeleteBudget = async (id: string) => {
    if (!window.confirm('Hapus aturan anggaran ini?')) return;
    await deleteBudget(id);
    showToast('Aturan anggaran dihapus.', 'info');
  };

  const maxExpenseCat = monthly.expense_by_category[0]?.amount_idr ?? 1;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="row-between">
        <div>
          <h1 style={{ margin: 0, fontSize: 19, fontWeight: 600, letterSpacing: '-0.02em' }}>
            Uang
          </h1>
          <div className="text-muted mono-num" style={{ fontSize: 12 }}>
            Total Saldo Aktif: <strong style={{ color: 'var(--fg-default)' }}>{formatIDR(totalAssets)}</strong>
          </div>
        </div>
        <div className="row-center" style={{ gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onOpenTxModal({ kind: 'transfer' })}
          >
            <ArrowLeftRight size={13} /> Transfer
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onOpenTxModal({ kind: 'expense' })}
          >
            <Plus size={14} /> Catat
          </button>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="segmented" role="tablist">
        {(
          [
            { id: 'summary', label: 'Ringkasan' },
            { id: 'transactions', label: 'Transaksi' },
            { id: 'wallets', label: 'Dompet' },
            { id: 'budgets', label: 'Anggaran' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            className={`segmented-btn ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Month Switcher (for summary, transactions, budgets) */}
      {tab !== 'wallets' ? (
        <div className="card" style={{ padding: '8px 10px' }}>
          <div className="month-nav">
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              aria-label="Bulan sebelumnya"
              onClick={() => setActiveMonth((m) => addMonthsToMonthStr(m, -1))}
            >
              <ChevronLeft size={16} />
            </button>
            <div className="row-center" style={{ gap: 8 }}>
              <span className="month-nav-label">{formatDisplayMonth(activeMonth)}</span>
              {activeMonth !== currentMonthStr ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setActiveMonth(currentMonthStr)}
                >
                  Bulan Ini
                </button>
              ) : null}
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              aria-label="Bulan berikutnya"
              onClick={() => setActiveMonth((m) => addMonthsToMonthStr(m, 1))}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      ) : null}

      {/* ---------- SUMMARY TAB ---------- */}
      {tab === 'summary' ? (
        <>
          <div className="kpi-grid-3">
            <div className="kpi-card" style={{ padding: 10 }}>
              <div className="kpi-label">Pemasukan</div>
              <div className="mono-num" style={{ fontSize: 13.5, fontWeight: 600, color: '#56d364' }}>
                {formatIDRCompact(monthly.income_idr)}
              </div>
            </div>
            <div className="kpi-card" style={{ padding: 10 }}>
              <div className="kpi-label">Pengeluaran</div>
              <div className="mono-num" style={{ fontSize: 13.5, fontWeight: 600, color: '#ff7b72' }}>
                {formatIDRCompact(monthly.expense_idr)}
              </div>
            </div>
            <div className="kpi-card" style={{ padding: 10 }}>
              <div className="kpi-label">Selisih</div>
              <div
                className="mono-num"
                style={{
                  fontSize: 13.5,
                  fontWeight: 600,
                  color: monthly.net_idr >= 0 ? 'var(--fg-default)' : '#ff7b72',
                }}
              >
                {formatIDRCompact(monthly.net_idr)}
              </div>
            </div>
          </div>

          {monthly.transfer_total_idr > 0 ? (
            <div className="text-muted mono-num" style={{ fontSize: 11.5, paddingLeft: 2 }}>
              Transfer internal bulan ini (tidak dihitung sebagai pengeluaran/pemasukan):{' '}
              <strong>{formatIDR(monthly.transfer_total_idr)}</strong>
            </div>
          ) : null}

          {/* Budget Snapshot */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Status Anggaran</h2>
              <button type="button" className="btn btn-sm" onClick={() => setTab('budgets')}>
                Kelola
              </button>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {monthly.total_budget ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="row-between" style={{ fontSize: 12.5 }}>
                    <span style={{ fontWeight: 600 }}>Total Bulanan</span>
                    <span
                      className={`mono-num ${monthly.total_budget.over_budget ? 'text-red' : 'text-green'}`}
                      style={{ fontWeight: 600 }}
                    >
                      {monthly.total_budget.over_budget
                        ? `Terlampaui ${formatIDR(Math.abs(monthly.total_budget.remaining_idr))}`
                        : `Sisa ${formatIDR(monthly.total_budget.remaining_idr)}`}
                    </span>
                  </div>
                  <div className="progress-track">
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
                  <div className="row-between text-muted mono-num" style={{ fontSize: 11 }}>
                    <span>Terpakai {formatIDR(monthly.expense_idr)}</span>
                    <span>
                      Batas {formatIDR(monthly.total_budget.budget.amount_idr)} ({monthly.total_budget.percent}%)
                    </span>
                  </div>
                </div>
              ) : (
                <div className="row-between">
                  <span className="text-muted" style={{ fontSize: 12.5 }}>
                    Belum ada batas anggaran total bulanan.
                  </span>
                  <button type="button" className="btn btn-sm" onClick={() => openAddBudget(null)}>
                    <Plus size={13} /> Atur
                  </button>
                </div>
              )}

              {monthly.category_budgets.length > 0 ? (
                <>
                  <div className="divider" />
                  {monthly.category_budgets.map((bp) => (
                    <div key={bp.budget.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div className="row-between" style={{ fontSize: 12 }}>
                        <span className="row-center" style={{ gap: 6 }}>
                          <span
                            style={{ width: 8, height: 8, borderRadius: '50%', background: bp.category_color }}
                          />
                          {bp.category_name}
                        </span>
                        <span className={`mono-num ${bp.over_budget ? 'text-red' : 'text-muted'}`}>
                          {formatIDRCompact(bp.spent_idr)} / {formatIDRCompact(bp.budget.amount_idr)} ({bp.percent}%)
                        </span>
                      </div>
                      <div className="progress-track" style={{ height: 5 }}>
                        <div
                          className="progress-fill"
                          style={{
                            width: `${Math.min(100, bp.percent)}%`,
                            background: bp.over_budget ? '#f85149' : bp.category_color,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </>
              ) : null}
            </div>
          </section>

          {/* Expense Breakdown */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Pengeluaran per Kategori</h2>
              <span className="text-muted mono-num" style={{ fontSize: 11.5 }}>
                {formatIDR(monthly.expense_idr)}
              </span>
            </div>
            {monthly.expense_by_category.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-title">Belum ada pengeluaran bulan ini</div>
                <div className="empty-state-desc">
                  Catat pengeluaran dalam IDR bulat untuk melihat rincian per kategori.
                </div>
              </div>
            ) : (
              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                {monthly.expense_by_category.map((item) => {
                  const pct = monthly.expense_idr > 0 ? Math.round((item.amount_idr / monthly.expense_idr) * 100) : 0;
                  const barWidth = Math.max(4, Math.round((item.amount_idr / maxExpenseCat) * 100));
                  return (
                    <div key={item.category_id ?? 'uncat'} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div className="row-between" style={{ fontSize: 12.5 }}>
                        <span className="row-center" style={{ gap: 6 }}>
                          <span style={{ width: 9, height: 9, borderRadius: 3, background: item.color }} />
                          <span>{item.name}</span>
                          <span className="text-subtle" style={{ fontSize: 11 }}>({item.count}×)</span>
                        </span>
                        <span className="mono-num" style={{ fontWeight: 600 }}>
                          {formatIDR(item.amount_idr)}{' '}
                          <span className="text-muted" style={{ fontWeight: 400, fontSize: 11 }}>
                            {pct}%
                          </span>
                        </span>
                      </div>
                      <div className="progress-track" style={{ height: 6 }}>
                        <div
                          className="progress-fill"
                          style={{ width: `${barWidth}%`, background: item.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      ) : null}

      {/* ---------- TRANSACTIONS TAB ---------- */}
      {tab === 'transactions' ? (
        <>
          <div className="card card-padded" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ position: 'relative' }}>
              <Search
                size={14}
                className="text-subtle"
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                type="text"
                className="input"
                style={{ paddingLeft: 32 }}
                placeholder="Cari catatan, kategori, atau dompet..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <div className="form-row-responsive" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              <select
                className="select"
                style={{ fontSize: 12, padding: '6px 8px' }}
                value={filterKind}
                onChange={(e) => setFilterKind(e.target.value as 'all' | TransactionKind)}
              >
                <option value="all">Semua Jenis</option>
                <option value="expense">Pengeluaran</option>
                <option value="income">Pemasukan</option>
                <option value="transfer">Transfer</option>
              </select>
              <select
                className="select"
                style={{ fontSize: 12, padding: '6px 8px' }}
                value={filterWallet}
                onChange={(e) => setFilterWallet(e.target.value)}
              >
                <option value="all">Semua Dompet</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              <select
                className="select"
                style={{ fontSize: 12, padding: '6px 8px' }}
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
              >
                <option value="all">Semua Kategori</option>
                {categories
                  .filter((c) => c.kind !== 'schedule')
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Riwayat Transaksi</h2>
              <span className="text-muted mono-num" style={{ fontSize: 11.5 }}>
                {filteredTransactions.length} entri
              </span>
            </div>
            {filteredTransactions.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-title">Tidak ada transaksi ditemukan</div>
                <div className="empty-state-desc">
                  Coba ubah filter atau catat transaksi baru untuk bulan ini.
                </div>
              </div>
            ) : (
              <div className="list-group">
                {filteredTransactions.map((tx) => {
                  const cat = tx.category_id ? catMap.get(tx.category_id) : undefined;
                  const fromW = walletMap.get(tx.wallet_id);
                  const toW = tx.to_wallet_id ? walletMap.get(tx.to_wallet_id) : undefined;
                  const color =
                    tx.kind === 'transfer'
                      ? '#58a6ff'
                      : cat?.color ?? (tx.kind === 'income' ? '#39d353' : '#f85149');
                  return (
                    <div
                      key={tx.id}
                      className="list-row list-row-clickable"
                      onClick={() => onOpenTxModal({ editing: tx })}
                    >
                      <div className="list-row-main">
                        <div className="icon-dot" style={{ background: `${color}1f`, color }}>
                          {tx.kind === 'transfer' ? (
                            <ArrowLeftRight size={15} />
                          ) : cat ? (
                            <CategoryIcon name={cat.icon} size={15} color={color} />
                          ) : tx.kind === 'income' ? (
                            <ArrowDownLeft size={15} />
                          ) : (
                            <ArrowUpRight size={15} />
                          )}
                        </div>
                        <div className="list-row-text">
                          <div className="list-row-title">
                            {tx.kind === 'transfer'
                              ? `${fromW?.name ?? '?'} → ${toW?.name ?? '?'}`
                              : tx.notes || cat?.name || (tx.kind === 'income' ? 'Pemasukan' : 'Pengeluaran')}
                          </div>
                          <div className="list-row-meta">
                            <span className="mono-num">
                              {formatDisplayDate(tx.local_date, 'dayMonth')} {getLocalTimeString(tx.occurred_at_utc, tx.timezone)}
                            </span>
                            <span>• {tx.kind === 'transfer' ? 'Transfer' : cat?.name ?? 'Tanpa kategori'}</span>
                            {tx.kind !== 'transfer' ? <span>• {fromW?.name ?? 'Dompet'}</span> : null}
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
        </>
      ) : null}

      {/* ---------- WALLETS TAB ---------- */}
      {tab === 'wallets' ? (
        <>
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <WalletIcon size={14} /> Daftar Dompet
              </h2>
              <button type="button" className="btn btn-sm btn-primary" onClick={openAddWallet}>
                <Plus size={13} /> Dompet
              </button>
            </div>
            <div className="list-group">
              {walletBalances.map(({ wallet, balance_idr, total_income_idr, total_expense_idr }) => (
                <div key={wallet.id} className="list-row" style={{ opacity: wallet.archived ? 0.55 : 1 }}>
                  <div className="list-row-main">
                    <div className="icon-dot" style={{ background: 'var(--bg-subtle)', color: 'var(--accent-blue)' }}>
                      <WalletKindIcon kind={wallet.kind} size={16} />
                    </div>
                    <div className="list-row-text">
                      <div className="row-center" style={{ gap: 6 }}>
                        <span className="list-row-title">{wallet.name}</span>
                        <span className="badge">{WALLET_KIND_LABEL[wallet.kind]}</span>
                        {wallet.archived ? <span className="badge badge-amber">Arsip</span> : null}
                      </div>
                      <div className="list-row-meta mono-num">
                        <span>Awal {formatIDRCompact(wallet.initial_balance_idr)}</span>
                        <span>• +{formatIDRCompact(total_income_idr)}</span>
                        <span>• -{formatIDRCompact(total_expense_idr)}</span>
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                    <span
                      className="mono-num"
                      style={{
                        fontWeight: 600,
                        fontSize: 14,
                        color: balance_idr < 0 ? '#ff7b72' : 'var(--fg-default)',
                      }}
                    >
                      {formatIDR(balance_idr)}
                    </span>
                    <div className="row-center" style={{ gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '2px 6px' }}
                        onClick={() => openEditWallet(wallet)}
                        aria-label={`Edit ${wallet.name}`}
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '2px 6px' }}
                        onClick={async () => {
                          await setWalletArchived(wallet.id, !wallet.archived);
                          showToast(wallet.archived ? 'Dompet diaktifkan.' : 'Dompet diarsipkan.', 'info');
                        }}
                        aria-label={wallet.archived ? `Aktifkan ${wallet.name}` : `Arsipkan ${wallet.name}`}
                      >
                        <Archive size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
          <div className="text-muted" style={{ fontSize: 11.5, padding: '0 4px' }}>
            Saldo berjalan = Saldo awal + Pemasukan − Pengeluaran + Transfer masuk − Transfer keluar. Semua nilai disimpan sebagai bilangan bulat Rupiah (IDR).
          </div>
        </>
      ) : null}

      {/* ---------- BUDGETS TAB ---------- */}
      {tab === 'budgets' ? (
        <>
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Anggaran Aktif ({formatDisplayMonth(activeMonth)})</h2>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => openAddBudget(null)}>
                <Plus size={13} /> Atur
              </button>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="text-muted" style={{ fontSize: 12 }}>
                Anggaran berlaku mulai bulan yang dipilih tanpa <em>rollover</em>. Perubahan di bulan baru tidak mengubah laporan bulan sebelumnya.
              </div>

              {!monthly.total_budget && monthly.category_budgets.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-title">Belum ada anggaran aktif</div>
                  <div className="empty-state-desc">
                    Tetapkan batas pengeluaran total bulanan atau per kategori.
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {[...(monthly.total_budget ? [monthly.total_budget] : []), ...monthly.category_budgets].map(
                    (bp) => (
                      <div
                        key={bp.budget.id}
                        style={{
                          padding: 12,
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-canvas)',
                          border: '1px solid var(--border-default)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <div className="row-between">
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>{bp.category_name}</div>
                            <div className="text-subtle mono-num" style={{ fontSize: 11 }}>
                              Berlaku mulai {bp.budget.effective_month}
                            </div>
                          </div>
                          <div className="row-center" style={{ gap: 4 }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: '4px 6px' }}
                              onClick={() => openEditBudget(bp.budget)}
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: '4px 6px', color: 'var(--accent-red)' }}
                              onClick={() => handleDeleteBudget(bp.budget.id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{
                              width: `${Math.min(100, bp.percent)}%`,
                              background: bp.over_budget ? '#f85149' : bp.category_color,
                            }}
                          />
                        </div>
                        <div className="row-between mono-num" style={{ fontSize: 11.5 }}>
                          <span className="text-muted">
                            {formatIDR(bp.spent_idr)} / {formatIDR(bp.budget.amount_idr)} ({bp.percent}%)
                          </span>
                          <span className={bp.over_budget ? 'text-red' : 'text-green'} style={{ fontWeight: 600 }}>
                            {bp.over_budget
                              ? `-${formatIDR(Math.abs(bp.remaining_idr))}`
                              : `Sisa ${formatIDR(bp.remaining_idr)}`}
                          </span>
                        </div>
                      </div>
                    ),
                  )}
                </div>
              )}
            </div>
          </section>
        </>
      ) : null}

      {/* Wallet Modal */}
      <Modal
        open={walletModalOpen}
        title={editingWallet ? 'Edit Dompet' : 'Tambah Dompet'}
        onClose={() => setWalletModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setWalletModalOpen(false)}>
              Batal
            </button>
            <button type="submit" form="wallet-form" className="btn btn-primary">
              Simpan
            </button>
          </>
        }
      >
        <form id="wallet-form" className="form-stack" onSubmit={handleSaveWallet}>
          <div className="field">
            <label className="field-label" htmlFor="w-name">
              Nama Dompet
            </label>
            <input
              id="w-name"
              type="text"
              className="input"
              placeholder="Contoh: BCA, GoPay, Dompet Saku"
              value={walletName}
              onChange={(e) => setWalletName(e.target.value)}
            />
          </div>
          <div className="form-row">
            <div className="field">
              <label className="field-label" htmlFor="w-kind">
                Jenis
              </label>
              <select
                id="w-kind"
                className="select"
                value={walletKind}
                onChange={(e) => setWalletKind(e.target.value as WalletKind)}
              >
                <option value="cash">Tunai</option>
                <option value="bank">Bank</option>
                <option value="ewallet">E-Wallet</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="w-init">
                Saldo Awal (IDR bulat)
              </label>
              <input
                id="w-init"
                type="text"
                inputMode="numeric"
                className="input mono-num"
                value={walletInitBalance}
                onChange={(e) => setWalletInitBalance(e.target.value)}
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Budget Modal */}
      <Modal
        open={budgetModalOpen}
        title={editingBudget ? 'Ubah Batas Anggaran' : 'Atur Anggaran Bulanan'}
        onClose={() => setBudgetModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setBudgetModalOpen(false)}>
              Batal
            </button>
            <button type="submit" form="budget-form" className="btn btn-primary">
              Simpan
            </button>
          </>
        }
      >
        <form id="budget-form" className="form-stack" onSubmit={handleSaveBudget}>
          <div className="field">
            <label className="field-label" htmlFor="b-cat">
              Target Anggaran
            </label>
            <select
              id="b-cat"
              className="select"
              value={budgetCategoryId}
              onChange={(e) => setBudgetCategoryId(e.target.value)}
              disabled={Boolean(editingBudget)}
            >
              <option value="__total__">Total Pengeluaran Bulanan</option>
              {expenseCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  Kategori: {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <div className="field">
              <label className="field-label" htmlFor="b-amount">
                Batas Nominal (IDR)
              </label>
              <input
                id="b-amount"
                type="text"
                inputMode="numeric"
                className="input mono-num"
                placeholder="Contoh: 2000000"
                value={budgetAmountRaw}
                onChange={(e) => setBudgetAmountRaw(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="b-month">
                Berlaku Mulai Bulan
              </label>
              <input
                id="b-month"
                type="month"
                className="input mono-num"
                value={budgetEffectiveMonth}
                onChange={(e) => setBudgetEffectiveMonth(e.target.value)}
              />
            </div>
          </div>
          <span className="field-hint">
            Perubahan hanya berlaku mulai bulan terpilih ke depan, tanpa mengubah laporan bulan lama.
          </span>
        </form>
      </Modal>
    </div>
  );
}
