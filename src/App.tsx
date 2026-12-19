import { useEffect, useState } from 'react';
import { HashRouter, NavLink, Route, Routes } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Calendar,
  CalendarPlus,
  LayoutGrid,
  Plus,
  Settings,
  Wallet,
  WifiOff,
  CheckCircle2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import { DataProvider, useAppData } from './context/DataContext';
import { TodayPage } from './pages/TodayPage';
import { SchedulePage } from './pages/SchedulePage';
import { MoneyPage } from './pages/MoneyPage';
import { SettingsPage } from './pages/SettingsPage';
import { Modal } from './components/Modal';
import { TransactionModal } from './components/TransactionModal';
import { ScheduleEventModal } from './components/ScheduleEventModal';
import type { ScheduleOccurrence, Transaction, TransactionKind } from './types';

function AppShell() {
  const { ready, toasts, todayStr } = useAppData();
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);

  const [txModalState, setTxModalState] = useState<{
    open: boolean;
    kind: TransactionKind;
    date?: string;
    editing?: Transaction | null;
  }>({ open: false, kind: 'expense', date: todayStr, editing: null });

  const [eventModalState, setEventModalState] = useState<{
    open: boolean;
    date?: string;
    editing?: ScheduleOccurrence | null;
  }>({ open: false, date: todayStr, editing: null });

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const openTxModal = (opts: { kind?: TransactionKind; date?: string; editing?: Transaction | null }) => {
    setTxModalState({
      open: true,
      kind: opts.kind ?? 'expense',
      date: opts.date ?? todayStr,
      editing: opts.editing ?? null,
    });
  };

  const openEventModal = (opts: { date?: string; editing?: ScheduleOccurrence | null }) => {
    setEventModalState({
      open: true,
      date: opts.date ?? todayStr,
      editing: opts.editing ?? null,
    });
  };

  if (!ready) {
    return (
      <div className="app-shell" style={{ alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <div className="text-muted" style={{ fontSize: 13 }}>
          Memuat database lokal…
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <div className="brand-group">
            <img
              src={`${import.meta.env.BASE_URL}icons/favicon.svg`}
              alt="JadwalUang"
              className="brand-logo"
            />
            <div>
              <div className="brand-title">JadwalUang</div>
              <div className="brand-subtitle">Lokal · IndexedDB · IDR</div>
            </div>
          </div>
          {isOnline ? (
            <span className="badge badge-green">Offline-Ready</span>
          ) : (
            <span className="badge badge-amber">
              <WifiOff size={11} /> Offline
            </span>
          )}
        </div>
      </header>

      <main className="app-main">
        <Routes>
          <Route
            path="/"
            element={<TodayPage onOpenTxModal={openTxModal} onOpenEventModal={openEventModal} />}
          />
          <Route
            path="/jadwal"
            element={<SchedulePage onOpenEventModal={openEventModal} />}
          />
          <Route
            path="/uang"
            element={<MoneyPage onOpenTxModal={openTxModal} />}
          />
          <Route path="/pengaturan" element={<SettingsPage />} />
          <Route
            path="*"
            element={<TodayPage onOpenTxModal={openTxModal} onOpenEventModal={openEventModal} />}
          />
        </Routes>
      </main>

      {/* Bottom Navigation Bar (4 Main Tabs + Quick Add) */}
      <nav className="bottom-nav" aria-label="Navigasi utama">
        <div className="bottom-nav-inner">
          <NavLink to="/" end className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <LayoutGrid size={19} />
            <span>Hari Ini</span>
          </NavLink>
          <NavLink to="/jadwal" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <Calendar size={19} />
            <span>Jadwal</span>
          </NavLink>
          <button
            type="button"
            className="quick-add-btn"
            aria-label="Tambah cepat"
            onClick={() => setQuickMenuOpen(true)}
          >
            <Plus size={22} strokeWidth={2.5} />
          </button>
          <NavLink to="/uang" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <Wallet size={19} />
            <span>Uang</span>
          </NavLink>
          <NavLink to="/pengaturan" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <Settings size={19} />
            <span>Pengaturan</span>
          </NavLink>
        </div>
      </nav>

      {/* Quick Add Menu Modal */}
      <Modal
        open={quickMenuOpen}
        title="Tambah Cepat"
        onClose={() => setQuickMenuOpen(false)}
      >
        <div className="quick-menu-grid">
          <button
            type="button"
            className="quick-menu-card"
            onClick={() => {
              setQuickMenuOpen(false);
              openTxModal({ kind: 'expense', date: todayStr });
            }}
          >
            <div className="icon-dot" style={{ background: 'rgba(248, 81, 73, 0.16)', color: '#ff7b72' }}>
              <ArrowUpRight size={17} />
            </div>
            <span className="quick-menu-title">Pengeluaran</span>
            <span className="quick-menu-desc">Catat belanja / tagihan IDR</span>
          </button>
          <button
            type="button"
            className="quick-menu-card"
            onClick={() => {
              setQuickMenuOpen(false);
              openTxModal({ kind: 'income', date: todayStr });
            }}
          >
            <div className="icon-dot" style={{ background: 'rgba(57, 211, 83, 0.16)', color: '#56d364' }}>
              <ArrowDownLeft size={17} />
            </div>
            <span className="quick-menu-title">Pemasukan</span>
            <span className="quick-menu-desc">Catat gaji / bonus IDR</span>
          </button>
          <button
            type="button"
            className="quick-menu-card"
            onClick={() => {
              setQuickMenuOpen(false);
              openEventModal({ date: todayStr });
            }}
          >
            <div className="icon-dot" style={{ background: 'rgba(88, 166, 255, 0.16)', color: '#58a6ff' }}>
              <CalendarPlus size={17} />
            </div>
            <span className="quick-menu-title">Jadwal / Checklist</span>
            <span className="quick-menu-desc">Sekali atau berulang</span>
          </button>
          <button
            type="button"
            className="quick-menu-card"
            onClick={() => {
              setQuickMenuOpen(false);
              openTxModal({ kind: 'transfer', date: todayStr });
            }}
          >
            <div className="icon-dot" style={{ background: 'rgba(43, 186, 197, 0.18)', color: '#56d4dd' }}>
              <ArrowLeftRight size={17} />
            </div>
            <span className="quick-menu-title">Transfer Dompet</span>
            <span className="quick-menu-desc">Pindah saldo antardompet</span>
          </button>
        </div>
      </Modal>

      {/* Shared Transaction & Schedule Modals */}
      <TransactionModal
        open={txModalState.open}
        initialKind={txModalState.kind}
        initialDate={txModalState.date}
        editing={txModalState.editing}
        onClose={() => setTxModalState((prev) => ({ ...prev, open: false, editing: null }))}
      />

      <ScheduleEventModal
        open={eventModalState.open}
        initialDate={eventModalState.date}
        editingOccurrence={eventModalState.editing}
        onClose={() => setEventModalState((prev) => ({ ...prev, open: false, editing: null }))}
      />

      {/* Toast Container */}
      <div className="toast-container" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>
            {t.tone === 'error' ? (
              <AlertCircle size={15} color="#ff7b72" />
            ) : t.tone === 'teal' ? (
              <Sparkles size={15} color="#56d4dd" />
            ) : (
              <CheckCircle2 size={15} color="#56d364" />
            )}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function App() {
  return (
    <HashRouter>
      <DataProvider>
        <AppShell />
      </DataProvider>
    </HashRouter>
  );
}
