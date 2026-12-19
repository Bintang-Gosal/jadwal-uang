import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, initializeDatabase } from '../db';
import {
  DEFAULT_TIMEZONE,
  SETTINGS_SINGLETON_ID,
  type AppSettings,
  type Budget,
  type Category,
  type DailyCheckin,
  type ScheduleEvent,
  type Transaction,
  type Wallet,
} from '../types';
import { getLocalDateString, getLocalMonthString } from '../domain';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'error' | 'teal' | 'info';
}

interface DataContextValue {
  ready: boolean;
  settings: AppSettings;
  todayStr: string;
  currentMonthStr: string;
  scheduleEvents: ScheduleEvent[];
  dailyCheckins: DailyCheckin[];
  categories: Category[];
  wallets: Wallet[];
  transactions: Transaction[];
  budgets: Budget[];
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
  toasts: ToastMessage[];
}

const fallbackSettings: AppSettings = {
  id: SETTINGS_SINGLETON_ID,
  timezone: DEFAULT_TIMEZONE,
  locale: 'id-ID',
  currency: 'IDR',
  last_backup_at: null,
  backup_reminder_days: 7,
  updated_at: '',
};

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    let active = true;
    initializeDatabase()
      .catch((err) => {
        console.error('Gagal inisialisasi IndexedDB:', err);
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2900);
  }, []);

  const settings = useLiveQuery(() => db.settings.get(SETTINGS_SINGLETON_ID), []) ?? fallbackSettings;
  const scheduleEvents = useLiveQuery(() => db.schedule_events.toArray(), []) ?? [];
  const dailyCheckins = useLiveQuery(() => db.daily_checkins.toArray(), []) ?? [];
  const categories =
    useLiveQuery(
      () => db.categories.orderBy('sort_order').toArray(),
      [],
    ) ?? [];
  const wallets = useLiveQuery(() => db.wallets.toArray(), []) ?? [];
  const transactions = useLiveQuery(() => db.transactions.toArray(), []) ?? [];
  const budgets = useLiveQuery(() => db.budgets.toArray(), []) ?? [];

  const timeZone = settings.timezone || DEFAULT_TIMEZONE;
  const now = new Date();
  const todayStr = getLocalDateString(now, timeZone);
  const currentMonthStr = getLocalMonthString(now, timeZone);

  return (
    <DataContext.Provider
      value={{
        ready,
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
        toasts,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useAppData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) {
    throw new Error('useAppData harus dipakai di dalam DataProvider.');
  }
  return ctx;
}
