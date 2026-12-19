import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Trash2, Info } from 'lucide-react';
import { Modal } from './Modal';
import { useAppData } from '../context/DataContext';
import { deleteTransaction, saveTransaction } from '../db';
import { getLocalTimeString, parseIDR } from '../domain';
import type { Transaction, TransactionKind } from '../types';

const txFormSchema = z
  .object({
    kind: z.enum(['expense', 'income', 'transfer']),
    amount_raw: z.string().min(1, 'Nominal wajib diisi.'),
    wallet_id: z.string().min(1, 'Pilih dompet.'),
    to_wallet_id: z.string().optional(),
    category_id: z.string().optional(),
    local_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal tidak valid.'),
    local_time: z.string().regex(/^\d{2}:\d{2}$/, 'Jam tidak valid.'),
    notes: z.string().max(300).optional(),
  })
  .superRefine((val, ctx) => {
    const parsed = parseIDR(val.amount_raw);
    if (parsed === null || parsed <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['amount_raw'],
        message: 'Masukkan nominal IDR bulat lebih dari 0.',
      });
    }
    if (val.kind === 'transfer') {
      if (!val.to_wallet_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['to_wallet_id'],
          message: 'Pilih dompet tujuan transfer.',
        });
      } else if (val.to_wallet_id === val.wallet_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['to_wallet_id'],
          message: 'Dompet tujuan harus berbeda dari dompet asal.',
        });
      }
    }
  });

type TxFormValues = z.infer<typeof txFormSchema>;

interface TransactionModalProps {
  open: boolean;
  initialKind?: TransactionKind;
  initialDate?: string;
  editing?: Transaction | null;
  onClose: () => void;
  onSaved?: () => void;
}

export function TransactionModal({
  open,
  initialKind = 'expense',
  initialDate,
  editing,
  onClose,
  onSaved,
}: TransactionModalProps) {
  const { wallets, categories, settings, todayStr, showToast } = useAppData();

  const activeWallets = wallets.filter(
    (w) => !w.archived || w.id === editing?.wallet_id || w.id === editing?.to_wallet_id,
  );

  const nowTime = getLocalTimeString(new Date().toISOString(), settings.timezone);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<TxFormValues>({
    resolver: zodResolver(txFormSchema),
    defaultValues: {
      kind: initialKind,
      amount_raw: '',
      wallet_id: activeWallets[0]?.id ?? '',
      to_wallet_id: activeWallets[1]?.id ?? '',
      category_id: '',
      local_date: initialDate ?? todayStr,
      local_time: nowTime,
      notes: '',
    },
  });

  const currentKind = watch('kind');
  const currentWalletId = watch('wallet_id');

  const availableCategories = categories.filter(
    (c) =>
      c.kind === (currentKind === 'income' ? 'income' : 'expense') &&
      (!c.archived || c.id === editing?.category_id),
  );

  useEffect(() => {
    if (!open) return;
    if (editing) {
      reset({
        kind: editing.kind,
        amount_raw: String(Math.round(editing.amount_idr)),
        wallet_id: editing.wallet_id,
        to_wallet_id: editing.to_wallet_id ?? '',
        category_id: editing.category_id ?? '',
        local_date: editing.local_date,
        local_time: getLocalTimeString(editing.occurred_at_utc, editing.timezone),
        notes: editing.notes ?? '',
      });
    } else {
      const defCats = categories.filter(
        (c) => c.kind === (initialKind === 'income' ? 'income' : 'expense') && !c.archived,
      );
      const firstWallet = activeWallets[0]?.id ?? '';
      const secondWallet = activeWallets.find((w) => w.id !== firstWallet)?.id ?? '';
      reset({
        kind: initialKind,
        amount_raw: '',
        wallet_id: firstWallet,
        to_wallet_id: secondWallet,
        category_id: initialKind === 'transfer' ? '' : (defCats[0]?.id ?? ''),
        local_date: initialDate ?? todayStr,
        local_time: getLocalTimeString(new Date().toISOString(), settings.timezone),
        notes: '',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, initialKind, initialDate]);

  useEffect(() => {
    if (!open || currentKind === 'transfer') return;
    const valid = availableCategories.some((c) => c.id === watch('category_id'));
    if (!valid && availableCategories.length > 0) {
      setValue('category_id', availableCategories[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentKind, open]);

  const onSubmit = async (values: TxFormValues) => {
    const amount = parseIDR(values.amount_raw);
    if (!amount || amount <= 0) return;
    try {
      await saveTransaction({
        id: editing?.id,
        kind: values.kind,
        amount_idr: amount,
        wallet_id: values.wallet_id,
        to_wallet_id: values.kind === 'transfer' ? (values.to_wallet_id || null) : null,
        category_id: values.kind === 'transfer' ? null : (values.category_id || null),
        local_date: values.local_date,
        local_time: values.local_time,
        timezone: editing?.timezone ?? settings.timezone,
        notes: values.notes,
      });
      showToast(
        editing
          ? 'Transaksi diperbarui.'
          : values.kind === 'expense'
            ? 'Pengeluaran dicatat.'
            : values.kind === 'income'
              ? 'Pemasukan dicatat.'
              : 'Transfer dicatat.',
        'success',
      );
      onSaved?.();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan transaksi.', 'error');
    }
  };

  const handleDelete = async () => {
    if (!editing) return;
    if (!window.confirm('Hapus transaksi ini?')) return;
    await deleteTransaction(editing.id);
    showToast('Transaksi dihapus.', 'info');
    onSaved?.();
    onClose();
  };

  const title = editing
    ? 'Edit Transaksi'
    : currentKind === 'expense'
      ? 'Catat Pengeluaran'
      : currentKind === 'income'
        ? 'Catat Pemasukan'
        : 'Transfer Antardompet';

  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      footer={
        <>
          {editing ? (
            <button
              type="button"
              className="btn btn-danger"
              style={{ marginRight: 'auto' }}
              onClick={handleDelete}
            >
              <Trash2 size={14} /> Hapus
            </button>
          ) : null}
          <button type="button" className="btn" onClick={onClose}>
            Batal
          </button>
          <button
            type="submit"
            form="tx-form"
            className="btn btn-primary"
            disabled={isSubmitting || activeWallets.length === 0}
          >
            {editing ? 'Simpan Perubahan' : 'Simpan'}
          </button>
        </>
      }
    >
      <form id="tx-form" className="form-stack" onSubmit={handleSubmit(onSubmit)}>
        <div className="segmented" role="tablist">
          {(
            [
              { id: 'expense', label: 'Pengeluaran' },
              { id: 'income', label: 'Pemasukan' },
              { id: 'transfer', label: 'Transfer' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`segmented-btn ${currentKind === tab.id ? 'active' : ''}`}
              onClick={() => setValue('kind', tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="field">
          <label className="field-label" htmlFor="tx-amount">
            Nominal (IDR bulat)
          </label>
          <input
            id="tx-amount"
            type="text"
            inputMode="numeric"
            placeholder="Contoh: 25000"
            className="input mono-num"
            {...register('amount_raw')}
          />
          {errors.amount_raw ? <span className="field-error">{errors.amount_raw.message}</span> : null}
        </div>

        {currentKind === 'transfer' ? (
          <>
            <div className="form-row">
              <div className="field">
                <label className="field-label" htmlFor="tx-wallet-from">
                  Dompet Asal
                </label>
                <select id="tx-wallet-from" className="select" {...register('wallet_id')}>
                  {activeWallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="tx-wallet-to">
                  Dompet Tujuan
                </label>
                <select id="tx-wallet-to" className="select" {...register('to_wallet_id')}>
                  <option value="">Pilih tujuan</option>
                  {activeWallets
                    .filter((w) => w.id !== currentWalletId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                </select>
                {errors.to_wallet_id ? (
                  <span className="field-error">{errors.to_wallet_id.message}</span>
                ) : null}
              </div>
            </div>
            <div className="alert alert-teal" style={{ padding: '8px 10px', fontSize: '11.5px' }}>
              <Info size={14} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                Transfer tidak dihitung sebagai pengeluaran. Jika ada biaya admin bank/e-wallet, catat terpisah sebagai pengeluaran kategori <strong>Biaya Admin</strong>.
              </span>
            </div>
          </>
        ) : (
          <div className="form-row form-row-responsive">
            <div className="field">
              <label className="field-label" htmlFor="tx-wallet">
                Dompet
              </label>
              <select id="tx-wallet" className="select" {...register('wallet_id')}>
                {activeWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              {errors.wallet_id ? <span className="field-error">{errors.wallet_id.message}</span> : null}
            </div>
            <div className="field">
              <label className="field-label" htmlFor="tx-category">
                Kategori
              </label>
              <select id="tx-category" className="select" {...register('category_id')}>
                <option value="">Tanpa kategori</option>
                {availableCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <div className="form-row">
          <div className="field">
            <label className="field-label" htmlFor="tx-date">
              Tanggal
            </label>
            <input id="tx-date" type="date" className="input mono-num" {...register('local_date')} />
            {errors.local_date ? <span className="field-error">{errors.local_date.message}</span> : null}
          </div>
          <div className="field">
            <label className="field-label" htmlFor="tx-time">
              Waktu ({editing?.timezone ?? settings.timezone})
            </label>
            <input id="tx-time" type="time" className="input mono-num" {...register('local_time')} />
            {errors.local_time ? <span className="field-error">{errors.local_time.message}</span> : null}
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="tx-notes">
            Catatan (opsional)
          </label>
          <input
            id="tx-notes"
            type="text"
            placeholder="Misalnya: Kopi pagi, bayar listrik..."
            className="input"
            {...register('notes')}
          />
        </div>
      </form>
    </Modal>
  );
}
