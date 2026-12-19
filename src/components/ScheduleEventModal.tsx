import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Trash2, Repeat } from 'lucide-react';
import { Modal } from './Modal';
import { useAppData } from '../context/DataContext';
import {
  createScheduleEvent,
  deleteScheduleEventWithScope,
  updateScheduleEventWithScope,
  type RecurringScope,
} from '../db';
import { getLocalTimeString } from '../domain';
import type { RecurrenceFreq, ScheduleOccurrence } from '../types';

const eventFormSchema = z.object({
  title: z.string().trim().min(1, 'Judul jadwal wajib diisi.').max(120),
  notes: z.string().max(500).optional(),
  local_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal tidak valid.'),
  all_day: z.boolean(),
  start_time: z.string(),
  end_time: z.string().optional(),
  category_id: z.string().optional(),
  timezone: z.string().min(1),
  freq: z.enum(['none', 'daily', 'weekly', 'monthly', 'yearly']),
  interval: z.number().int().min(1).max(365),
  until: z.string().optional(),
  completed: z.boolean(),
});

type EventFormValues = z.infer<typeof eventFormSchema>;

interface ScheduleEventModalProps {
  open: boolean;
  initialDate?: string;
  editingOccurrence?: ScheduleOccurrence | null;
  onClose: () => void;
  onSaved?: () => void;
}

export function ScheduleEventModal({
  open,
  initialDate,
  editingOccurrence,
  onClose,
  onSaved,
}: ScheduleEventModalProps) {
  const { categories, settings, todayStr, showToast } = useAppData();
  const [scopePrompt, setScopePrompt] = useState<'edit' | 'delete' | null>(null);
  const [pendingValues, setPendingValues] = useState<EventFormValues | null>(null);

  const scheduleCategories = categories.filter(
    (c) => c.kind === 'schedule' && (!c.archived || c.id === editingOccurrence?.category_id),
  );

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<EventFormValues>({
    resolver: zodResolver(eventFormSchema),
    defaultValues: {
      title: '',
      notes: '',
      local_date: initialDate ?? todayStr,
      all_day: false,
      start_time: '09:00',
      end_time: '',
      category_id: scheduleCategories[0]?.id ?? '',
      timezone: settings.timezone,
      freq: 'none',
      interval: 1,
      until: '',
      completed: false,
    },
  });

  const isAllDay = watch('all_day');
  const freq = watch('freq') as RecurrenceFreq;

  useEffect(() => {
    if (!open) return;
    setScopePrompt(null);
    setPendingValues(null);

    if (editingOccurrence) {
      const ev = editingOccurrence.source_event;
      reset({
        title: ev.title,
        notes: ev.notes ?? '',
        local_date: editingOccurrence.date,
        all_day: ev.all_day,
        start_time: ev.all_day ? '09:00' : getLocalTimeString(ev.start_utc, ev.timezone),
        end_time: !ev.all_day && ev.end_utc ? getLocalTimeString(ev.end_utc, ev.timezone) : '',
        category_id: ev.category_id ?? '',
        timezone: ev.timezone,
        freq: ev.recurrence.freq,
        interval: ev.recurrence.interval ?? 1,
        until: ev.recurrence.until ?? '',
        completed: editingOccurrence.completed,
      });
    } else {
      reset({
        title: '',
        notes: '',
        local_date: initialDate ?? todayStr,
        all_day: false,
        start_time: '09:00',
        end_time: '',
        category_id: scheduleCategories[0]?.id ?? '',
        timezone: settings.timezone,
        freq: 'none',
        interval: 1,
        until: '',
        completed: false,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingOccurrence, initialDate]);

  const toSaveInput = (values: EventFormValues) => {
    const selectedCat = categories.find((c) => c.id === values.category_id);
    return {
      title: values.title,
      notes: values.notes,
      local_date: values.local_date,
      all_day: values.all_day,
      start_time: values.start_time || '09:00',
      end_time: values.end_time || undefined,
      timezone: values.timezone || settings.timezone,
      category_id: values.category_id || null,
      color: selectedCat?.color ?? '#58a6ff',
      recurrence: {
        freq: values.freq,
        interval: values.interval || 1,
        until: values.freq !== 'none' && values.until ? values.until : null,
      },
      completed: values.completed,
    };
  };

  const onSubmit = async (values: EventFormValues) => {
    try {
      if (!editingOccurrence) {
        await createScheduleEvent(toSaveInput(values));
        showToast('Jadwal ditambahkan.', 'success');
        onSaved?.();
        onClose();
        return;
      }

      if (editingOccurrence.is_recurring) {
        setPendingValues(values);
        setScopePrompt('edit');
        return;
      }

      await updateScheduleEventWithScope(
        editingOccurrence.source_event,
        editingOccurrence.date,
        toSaveInput(values),
        'all',
      );
      showToast('Jadwal diperbarui.', 'success');
      onSaved?.();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan jadwal.', 'error');
    }
  };

  const handleScopedAction = async (scope: RecurringScope) => {
    if (!editingOccurrence) return;
    try {
      if (scopePrompt === 'delete') {
        await deleteScheduleEventWithScope(
          editingOccurrence.source_event,
          editingOccurrence.date,
          scope,
        );
        showToast('Jadwal dihapus.', 'info');
      } else if (scopePrompt === 'edit' && pendingValues) {
        await updateScheduleEventWithScope(
          editingOccurrence.source_event,
          editingOccurrence.date,
          toSaveInput(pendingValues),
          scope,
        );
        showToast('Jadwal diperbarui.', 'success');
      }
      onSaved?.();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memproses perubahan jadwal.', 'error');
    }
  };

  const handleDeleteClick = async () => {
    if (!editingOccurrence) return;
    if (editingOccurrence.is_recurring) {
      setScopePrompt('delete');
      return;
    }
    if (!window.confirm('Hapus jadwal ini?')) return;
    await deleteScheduleEventWithScope(editingOccurrence.source_event, editingOccurrence.date, 'all');
    showToast('Jadwal dihapus.', 'info');
    onSaved?.();
    onClose();
  };

  if (scopePrompt && editingOccurrence) {
    return (
      <Modal
        open={open}
        title={scopePrompt === 'delete' ? 'Hapus Jadwal Berulang' : 'Simpan Perubahan Berulang'}
        onClose={() => setScopePrompt(null)}
        footer={
          <button type="button" className="btn" onClick={() => setScopePrompt(null)}>
            Kembali
          </button>
        }
      >
        <p style={{ margin: 0, color: 'var(--fg-muted)', fontSize: 13 }}>
          Jadwal <strong>{editingOccurrence.title}</strong> adalah bagian dari rangkaian berulang. Terapkan perubahan pada:
        </p>
        <div className="form-stack">
          <button
            type="button"
            className="quick-menu-card"
            onClick={() => handleScopedAction('single')}
          >
            <span className="quick-menu-title">Kejadian ini saja</span>
            <span className="quick-menu-desc">
              Hanya tanggal {editingOccurrence.date} yang berubah/dihapus.
            </span>
          </button>
          <button
            type="button"
            className="quick-menu-card"
            onClick={() => handleScopedAction('future')}
          >
            <span className="quick-menu-title">Ini dan seterusnya</span>
            <span className="quick-menu-desc">
              Berlaku mulai {editingOccurrence.date} ke depan; riwayat sebelumnya tetap aman.
            </span>
          </button>
          <button
            type="button"
            className={`quick-menu-card ${scopePrompt === 'delete' ? 'btn-danger' : ''}`}
            onClick={() => handleScopedAction('all')}
          >
            <span className="quick-menu-title">Seluruh rangkaian</span>
            <span className="quick-menu-desc">
              Mengubah/menghapus semua kemunculan dalam seri ini.
            </span>
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      title={editingOccurrence ? 'Edit Jadwal' : 'Tambah Jadwal / Checklist'}
      onClose={onClose}
      footer={
        <>
          {editingOccurrence ? (
            <button
              type="button"
              className="btn btn-danger"
              style={{ marginRight: 'auto' }}
              onClick={handleDeleteClick}
            >
              <Trash2 size={14} /> Hapus
            </button>
          ) : null}
          <button type="button" className="btn" onClick={onClose}>
            Batal
          </button>
          <button type="submit" form="event-form" className="btn btn-primary" disabled={isSubmitting}>
            {editingOccurrence ? 'Simpan' : 'Tambah'}
          </button>
        </>
      }
    >
      <form id="event-form" className="form-stack" onSubmit={handleSubmit(onSubmit)}>
        <div className="field">
          <label className="field-label" htmlFor="ev-title">
            Judul
          </label>
          <input
            id="ev-title"
            type="text"
            placeholder="Misalnya: Bayar internet, Olahraga pagi..."
            className="input"
            {...register('title')}
          />
          {errors.title ? <span className="field-error">{errors.title.message}</span> : null}
        </div>

        <div className="form-row form-row-responsive">
          <div className="field">
            <label className="field-label" htmlFor="ev-date">
              Tanggal
            </label>
            <input id="ev-date" type="date" className="input mono-num" {...register('local_date')} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="ev-category">
              Kategori
            </label>
            <select id="ev-category" className="select" {...register('category_id')}>
              <option value="">Umum</option>
              {scheduleCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="checkbox-row">
          <input type="checkbox" {...register('all_day')} />
          <span>Acara sepanjang hari</span>
        </label>

        {!isAllDay ? (
          <div className="form-row">
            <div className="field">
              <label className="field-label" htmlFor="ev-start">
                Jam Mulai
              </label>
              <input id="ev-start" type="time" className="input mono-num" {...register('start_time')} />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="ev-end">
                Jam Selesai (opsional)
              </label>
              <input id="ev-end" type="time" className="input mono-num" {...register('end_time')} />
            </div>
          </div>
        ) : null}

        <div className="card card-padded" style={{ background: 'var(--bg-canvas)', gap: 10, display: 'flex', flexDirection: 'column' }}>
          <div className="row-center" style={{ fontSize: 12, fontWeight: 600, color: 'var(--fg-muted)' }}>
            <Repeat size={13} />
            <span>Pengulangan Internal</span>
          </div>
          <div className="form-row form-row-responsive">
            <div className="field">
              <label className="field-label" htmlFor="ev-freq">
                Frekuensi
              </label>
              <select id="ev-freq" className="select" {...register('freq')}>
                <option value="none">Tidak berulang</option>
                <option value="daily">Harian</option>
                <option value="weekly">Mingguan</option>
                <option value="monthly">Bulanan</option>
                <option value="yearly">Tahunan</option>
              </select>
            </div>
            {freq !== 'none' ? (
              <div className="field">
                <label className="field-label" htmlFor="ev-interval">
                  Setiap (interval)
                </label>
                <input
                  id="ev-interval"
                  type="number"
                  min={1}
                  max={365}
                  className="input mono-num"
                  {...register('interval', { valueAsNumber: true })}
                />
              </div>
            ) : null}
          </div>
          {freq !== 'none' ? (
            <div className="field">
              <label className="field-label" htmlFor="ev-until">
                Berakhir tanggal (opsional)
              </label>
              <input id="ev-until" type="date" className="input mono-num" {...register('until')} />
              <span className="field-hint">Kosongkan bila berulang terus tanpa batas akhir.</span>
            </div>
          ) : null}
        </div>

        <div className="field">
          <label className="field-label" htmlFor="ev-notes">
            Catatan (opsional)
          </label>
          <textarea id="ev-notes" className="textarea" placeholder="Detail tambahan..." {...register('notes')} />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="ev-tz">
            Zona Waktu
          </label>
          <select id="ev-tz" className="select" {...register('timezone')}>
            <option value="Asia/Jakarta">Asia/Jakarta (WIB)</option>
            <option value="Asia/Makassar">Asia/Makassar (WITA)</option>
            <option value="Asia/Jayapura">Asia/Jayapura (WIT)</option>
            <option value="UTC">UTC</option>
          </select>
        </div>

        <label className="checkbox-row">
          <input type="checkbox" {...register('completed')} />
          <span>Tandai sudah selesai (checklist)</span>
        </label>
      </form>
    </Modal>
  );
}
