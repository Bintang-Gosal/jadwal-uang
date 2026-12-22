import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Repeat,
} from 'lucide-react';
import { useAppData } from '../context/DataContext';
import { toggleScheduleOccurrenceCompleted } from '../db';
import {
  addDays,
  addMonthsToMonthStr,
  expandScheduleEvents,
  formatDisplayDate,
  formatDisplayMonth,
  getMonthDateRange,
  getWeekdayIndexMonStart,
} from '../domain';
import type { ScheduleOccurrence } from '../types';

interface SchedulePageProps {
  onOpenEventModal: (opts: { date?: string; editing?: ScheduleOccurrence | null }) => void;
}

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

export function SchedulePage({ onOpenEventModal }: SchedulePageProps) {
  const { scheduleEvents, categories, settings, todayStr, currentMonthStr } = useAppData();

  const [viewMode, setViewMode] = useState<'calendar' | 'agenda'>('calendar');
  const [activeMonth, setActiveMonth] = useState<string>(currentMonthStr);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const prevTodayRef = useRef(todayStr);
  const prevMonthRef = useRef(currentMonthStr);

  useEffect(() => {
    const prevToday = prevTodayRef.current;
    if (prevToday !== todayStr) {
      prevTodayRef.current = todayStr;
      setSelectedDate((current) => (current === prevToday ? todayStr : current));
    }
  }, [todayStr]);

  useEffect(() => {
    const prevMonth = prevMonthRef.current;
    if (prevMonth !== currentMonthStr) {
      prevMonthRef.current = currentMonthStr;
      setActiveMonth((current) => (current === prevMonth ? currentMonthStr : current));
    }
  }, [currentMonthStr]);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const monthRange = useMemo(() => getMonthDateRange(activeMonth), [activeMonth]);

  // Expand full visible calendar grid (6 weeks)
  const calendarDays = useMemo(() => {
    const firstWeekday = getWeekdayIndexMonStart(monthRange.start);
    const gridStart = addDays(monthRange.start, -firstWeekday);
    const gridEnd = addDays(gridStart, 41);
    const days: Array<{ date: string; inMonth: boolean }> = [];
    for (let i = 0; i < 42; i += 1) {
      const date = addDays(gridStart, i);
      days.push({ date, inMonth: date.slice(0, 7) === activeMonth });
    }
    return { days, gridStart, gridEnd };
  }, [activeMonth, monthRange.start]);

  const monthOccurrences = useMemo(
    () =>
      expandScheduleEvents(
        scheduleEvents,
        calendarDays.gridStart,
        calendarDays.gridEnd,
        settings.timezone,
      ),
    [scheduleEvents, calendarDays.gridStart, calendarDays.gridEnd, settings.timezone],
  );

  const occByDate = useMemo(() => {
    const map = new Map<string, ScheduleOccurrence[]>();
    for (const occ of monthOccurrences) {
      const list = map.get(occ.date) ?? [];
      list.push(occ);
      map.set(occ.date, list);
    }
    return map;
  }, [monthOccurrences]);

  const selectedDayOccurrences = occByDate.get(selectedDate) ?? [];

  // Upcoming 30 days agenda view
  const agendaGroups = useMemo(() => {
    const start = todayStr;
    const end = addDays(todayStr, 30);
    const list = expandScheduleEvents(scheduleEvents, start, end, settings.timezone);
    const groups = new Map<string, ScheduleOccurrence[]>();
    for (const occ of list) {
      const arr = groups.get(occ.date) ?? [];
      arr.push(occ);
      groups.set(occ.date, arr);
    }
    return Array.from(groups.entries());
  }, [scheduleEvents, todayStr, settings.timezone]);

  const handleToggle = async (occ: ScheduleOccurrence) => {
    await toggleScheduleOccurrenceCompleted(occ.source_event, occ.date);
  };

  const renderOccurrenceRow = (occ: ScheduleOccurrence) => {
    const cat = occ.category_id ? catMap.get(occ.category_id) : undefined;
    const color = cat?.color ?? occ.color ?? '#58a6ff';
    return (
      <div key={occ.occurrence_key} className="list-row">
        <button
          type="button"
          className={`check-circle ${occ.completed ? 'checked' : ''}`}
          aria-label={occ.completed ? 'Batalkan selesai' : 'Tandai selesai'}
          onClick={() => handleToggle(occ)}
        >
          {occ.completed ? <Check size={13} strokeWidth={3} /> : null}
        </button>
        <div
          className="list-row-text list-row-clickable"
          style={{ cursor: 'pointer' }}
          onClick={() => onOpenEventModal({ editing: occ })}
        >
          <div className="row-center" style={{ gap: 6 }}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: color,
                flexShrink: 0,
              }}
            />
            <span className={`list-row-title ${occ.completed ? 'done' : ''}`}>
              {occ.title}
            </span>
          </div>
          <div className="list-row-meta" style={{ paddingLeft: 14 }}>
            <span className="mono-num">
              {occ.all_day
                ? 'Sepanjang hari'
                : occ.end_time
                  ? `${occ.start_time}–${occ.end_time}`
                  : occ.start_time}
            </span>
            {cat ? <span>• {cat.name}</span> : null}
            {occ.is_recurring ? (
              <span className="row-center" style={{ gap: 3 }}>
                <Repeat size={10} /> Berulang
              </span>
            ) : null}
          </div>
          {occ.notes ? (
            <div className="text-subtle" style={{ fontSize: 11.5, paddingLeft: 14, marginTop: 2 }}>
              {occ.notes}
            </div>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="row-between">
        <div>
          <h1 style={{ margin: 0, fontSize: 19, fontWeight: 600, letterSpacing: '-0.02em' }}>
            Jadwal
          </h1>
          <div className="text-muted" style={{ fontSize: 12 }}>
            Kalender internal 100% lokal (tanpa sync eksternal)
          </div>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => onOpenEventModal({ date: viewMode === 'calendar' ? selectedDate : todayStr })}
        >
          <Plus size={14} /> Tambah
        </button>
      </div>

      <div className="segmented" role="tablist">
        <button
          type="button"
          className={`segmented-btn ${viewMode === 'calendar' ? 'active' : ''}`}
          onClick={() => setViewMode('calendar')}
        >
          Kalender Bulanan
        </button>
        <button
          type="button"
          className={`segmented-btn ${viewMode === 'agenda' ? 'active' : ''}`}
          onClick={() => setViewMode('agenda')}
        >
          Agenda 30 Hari
        </button>
      </div>

      {viewMode === 'calendar' ? (
        <>
          <section className="card">
            <div className="card-header">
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
                    onClick={() => {
                      setActiveMonth(currentMonthStr);
                      setSelectedDate(todayStr);
                    }}
                  >
                    Hari Ini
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
            <div className="calendar-weekdays">
              {WEEKDAYS.map((d) => (
                <div key={d} className="calendar-weekday">
                  {d}
                </div>
              ))}
            </div>
            <div className="calendar-grid">
              {calendarDays.days.map(({ date, inMonth }) => {
                const list = occByDate.get(date) ?? [];
                const isToday = date === todayStr;
                const isSelected = date === selectedDate;
                return (
                  <button
                    key={date}
                    type="button"
                    className={`calendar-day ${inMonth ? '' : 'outside'} ${isToday ? 'today' : ''} ${
                      isSelected ? 'selected' : ''
                    }`}
                    onClick={() => {
                      setSelectedDate(date);
                      if (!inMonth) setActiveMonth(date.slice(0, 7));
                    }}
                  >
                    <span className="calendar-day-num mono-num">{Number(date.slice(8, 10))}</span>
                    {list.length > 0 ? (
                      <span className="calendar-dots">
                        {list.slice(0, 4).map((occ) => {
                          const cat = occ.category_id ? catMap.get(occ.category_id) : undefined;
                          const color = occ.completed
                            ? '#39d353'
                            : cat?.color ?? occ.color ?? '#58a6ff';
                          return (
                            <span
                              key={occ.occurrence_key}
                              className="calendar-dot"
                              style={{ background: color }}
                            />
                          );
                        })}
                        {list.length > 4 ? (
                          <span style={{ fontSize: 9, color: 'var(--fg-muted)' }}>+</span>
                        ) : null}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <CalendarIcon size={14} /> {formatDisplayDate(selectedDate, 'long')}
              </h2>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onOpenEventModal({ date: selectedDate })}
              >
                <Plus size={13} /> Jadwal
              </button>
            </div>
            {selectedDayOccurrences.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-title">Tidak ada jadwal pada tanggal ini</div>
                <div className="empty-state-desc">
                  Ketuk <strong>+ Jadwal</strong> untuk menambahkan agenda atau checklist harian.
                </div>
              </div>
            ) : (
              <div className="list-group">{selectedDayOccurrences.map(renderOccurrenceRow)}</div>
            )}
          </section>
        </>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {agendaGroups.length === 0 ? (
            <section className="card">
              <div className="empty-state">
                <CalendarIcon size={24} className="text-subtle" />
                <div className="empty-state-title">Agenda 30 hari ke depan kosong</div>
                <div className="empty-state-desc">
                  Tambahkan jadwal sekali atau berulang (harian, mingguan, bulanan, tahunan).
                </div>
              </div>
            </section>
          ) : (
            agendaGroups.map(([date, list]) => (
              <section key={date} className="card">
                <div className="card-header">
                  <h2 className="card-title">
                    {formatDisplayDate(date, 'long')}
                    {date === todayStr ? <span className="badge badge-blue">Hari Ini</span> : null}
                  </h2>
                  <span className="text-muted mono-num" style={{ fontSize: 11.5 }}>
                    {list.filter((i) => i.completed).length}/{list.length} selesai
                  </span>
                </div>
                <div className="list-group">{list.map(renderOccurrenceRow)}</div>
              </section>
            ))
          )}
        </div>
      )}
    </div>
  );
}
