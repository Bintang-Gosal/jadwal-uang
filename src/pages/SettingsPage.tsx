import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  Download,
  FileSpreadsheet,
  HardDrive,
  Pencil,
  Plus,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAppData } from '../context/DataContext';
import {
  initializeDatabase,
  saveCategory,
  setCategoryArchived,
  updateSettings,
  wipeAllLocalData,
} from '../db';
import {
  downloadJsonBackup,
  downloadTransactionsCsv,
  getPersistentStorageStatus,
  parseBackupJson,
  requestPersistentStorage,
  restoreJsonBackup,
} from '../backup';
import { formatDisplayDate } from '../domain';
import type { BackupPayload, Category, CategoryKind } from '../types';
import {
  CATEGORY_COLOR_OPTIONS,
  CATEGORY_ICON_OPTIONS,
  CategoryIcon,
} from '../components/Icons';
import { Modal } from '../components/Modal';

export function SettingsPage() {
  const {
    settings,
    categories,
    wallets,
    transactions,
    scheduleEvents,
    dailyCheckins,
    budgets,
    showToast,
  } = useAppData();

  const [catTab, setCatTab] = useState<CategoryKind>('expense');
  const [storageStatus, setStorageStatus] = useState<{ supported: boolean; persisted: boolean }>({
    supported: false,
    persisted: false,
  });

  // Category modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catName, setCatName] = useState('');
  const [catColor, setCatColor] = useState(CATEGORY_COLOR_OPTIONS[0]);
  const [catIcon, setCatIcon] = useState(CATEGORY_ICON_OPTIONS[0]);

  // Import backup modal
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingBackup, setPendingBackup] = useState<BackupPayload | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');

  // Wipe confirmation modal
  const [wipeModalOpen, setWipeModalOpen] = useState(false);
  const [wipeConfirmText, setWipeConfirmText] = useState('');

  useEffect(() => {
    getPersistentStorageStatus().then(setStorageStatus);
  }, []);

  const visibleCategories = categories.filter((c) => c.kind === catTab);

  const handleRequestPersist = async () => {
    const granted = await requestPersistentStorage();
    setStorageStatus({ supported: true, persisted: granted });
    showToast(
      granted
        ? 'Persistent storage aktif! Data lebih aman dari pembersihan otomatis browser.'
        : 'Browser belum memberikan izin persistent storage.',
      granted ? 'success' : 'info',
    );
  };

  const handleExportJson = async () => {
    try {
      const filename = await downloadJsonBackup(settings.timezone);
      showToast(`Backup diunduh: ${filename}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengekspor backup.', 'error');
    }
  };

  const handleExportCsv = () => {
    if (transactions.length === 0) {
      showToast('Belum ada transaksi untuk diekspor ke CSV.', 'info');
      return;
    }
    const filename = downloadTransactionsCsv(transactions, wallets, categories, settings.timezone);
    showToast(`CSV diunduh: ${filename}`, 'success');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseBackupJson(text);
      setPendingBackup(parsed);
      setImportMode('merge');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'File backup tidak valid.', 'error');
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingBackup) return;
    try {
      await restoreJsonBackup(pendingBackup, importMode);
      setPendingBackup(null);
      showToast(
        importMode === 'merge'
          ? 'Backup berhasil digabung ke data lokal.'
          : 'Seluruh data lokal berhasil diganti dari backup.',
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memulihkan backup.', 'error');
    }
  };

  const openAddCategory = () => {
    setEditingCat(null);
    setCatName('');
    setCatColor(CATEGORY_COLOR_OPTIONS[0]);
    setCatIcon(catTab === 'schedule' ? 'calendar' : catTab === 'income' ? 'briefcase' : 'tag');
    setCatModalOpen(true);
  };

  const openEditCategory = (cat: Category) => {
    setEditingCat(cat);
    setCatName(cat.name);
    setCatColor(cat.color);
    setCatIcon(cat.icon);
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) {
      showToast('Nama kategori wajib diisi.', 'error');
      return;
    }
    await saveCategory({
      id: editingCat?.id,
      name: catName.trim(),
      kind: editingCat?.kind ?? catTab,
      color: catColor,
      icon: catIcon,
    });
    showToast(editingCat ? 'Kategori diperbarui.' : 'Kategori ditambahkan.', 'success');
    setCatModalOpen(false);
  };

  const handleWipeAll = async () => {
    await wipeAllLocalData();
    await initializeDatabase();
    setWipeModalOpen(false);
    setWipeConfirmText('');
    showToast('Semua data lokal di IndexedDB telah dikosongkan.', 'info');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <h1 style={{ margin: 0, fontSize: 19, fontWeight: 600, letterSpacing: '-0.02em' }}>
          Pengaturan
        </h1>
        <div className="text-muted" style={{ fontSize: 12 }}>
          Data tersimpan 100% lokal di perangkat (IndexedDB)
        </div>
      </div>

      {/* Backup & Export */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <HardDrive size={14} /> Backup & Ekspor Data
          </h2>
          <span className="badge mono-num">
            {transactions.length} tx · {scheduleEvents.length} jadwal
          </span>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="text-muted" style={{ fontSize: 12 }}>
            Backup terakhir:{' '}
            <strong style={{ color: 'var(--fg-default)' }}>
              {settings.last_backup_at
                ? formatDisplayDate(settings.last_backup_at.slice(0, 10), 'short')
                : 'Belum pernah'}
            </strong>
          </div>

          <div className="form-row form-row-responsive">
            <button type="button" className="btn btn-primary" onClick={handleExportJson}>
              <Download size={14} /> Ekspor Backup JSON
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} /> Impor Backup JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
          </div>

          <button type="button" className="btn" onClick={handleExportCsv}>
            <FileSpreadsheet size={14} /> Ekspor CSV Keuangan (Spreadsheet)
          </button>

          <div className="divider" />

          <div className="row-between" style={{ gap: 10 }}>
            <div style={{ fontSize: 12 }}>
              <div style={{ fontWeight: 500 }}>Persistent Storage Browser</div>
              <div className="text-muted" style={{ fontSize: 11 }}>
                {!storageStatus.supported
                  ? 'Tidak didukung oleh browser ini.'
                  : storageStatus.persisted
                    ? 'Aktif — data dilindungi dari pembersihan otomatis.'
                    : 'Belum aktif — disarankan agar data tidak terhapus otomatis.'}
              </div>
            </div>
            {storageStatus.supported && !storageStatus.persisted ? (
              <button type="button" className="btn btn-sm" onClick={handleRequestPersist}>
                Aktifkan
              </button>
            ) : storageStatus.persisted ? (
              <span className="badge badge-green">Aktif</span>
            ) : null}
          </div>
        </div>
      </section>

      {/* Regional Preferences */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Preferensi Lokal</h2>
        </div>
        <div className="card-body form-stack">
          <div className="form-row form-row-responsive">
            <div className="field">
              <label className="field-label" htmlFor="set-tz">
                Zona Waktu Laporan
              </label>
              <select
                id="set-tz"
                className="select"
                value={settings.timezone}
                onChange={async (e) => {
                  await updateSettings({ timezone: e.target.value });
                  showToast(`Zona waktu diubah ke ${e.target.value}.`, 'success');
                }}
              >
                <option value="Asia/Jakarta">Asia/Jakarta (WIB)</option>
                <option value="Asia/Makassar">Asia/Makassar (WITA)</option>
                <option value="Asia/Jayapura">Asia/Jayapura (WIT)</option>
                <option value="UTC">UTC</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="set-reminder">
                Pengingat Backup (hari)
              </label>
              <input
                id="set-reminder"
                type="number"
                min={0}
                max={90}
                className="input mono-num"
                value={settings.backup_reminder_days}
                onChange={async (e) => {
                  const days = Math.max(0, Math.min(90, Number(e.target.value) || 0));
                  await updateSettings({ backup_reminder_days: days });
                }}
              />
            </div>
          </div>
          <div className="row-center" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className="badge">Bahasa: Indonesia</span>
            <span className="badge">Mata Uang: IDR (Bulat)</span>
            <span className="badge badge-teal">Tema: GitHub Dark</span>
          </div>
        </div>
      </section>

      {/* Categories Management */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Kategori</h2>
          <button type="button" className="btn btn-sm" onClick={openAddCategory}>
            <Plus size={13} /> Tambah
          </button>
        </div>
        <div className="card-body" style={{ paddingBottom: 8 }}>
          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${catTab === 'expense' ? 'active' : ''}`}
              onClick={() => setCatTab('expense')}
            >
              Pengeluaran
            </button>
            <button
              type="button"
              className={`segmented-btn ${catTab === 'income' ? 'active' : ''}`}
              onClick={() => setCatTab('income')}
            >
              Pemasukan
            </button>
            <button
              type="button"
              className={`segmented-btn ${catTab === 'schedule' ? 'active' : ''}`}
              onClick={() => setCatTab('schedule')}
            >
              Jadwal
            </button>
          </div>
        </div>
        <div className="list-group">
          {visibleCategories.map((cat) => (
            <div key={cat.id} className="list-row" style={{ opacity: cat.archived ? 0.52 : 1 }}>
              <div className="list-row-main">
                <div className="icon-dot" style={{ background: `${cat.color}22`, color: cat.color }}>
                  <CategoryIcon name={cat.icon} size={15} color={cat.color} />
                </div>
                <div className="list-row-text">
                  <div className="row-center" style={{ gap: 6 }}>
                    <span className="list-row-title">{cat.name}</span>
                    {cat.archived ? <span className="badge badge-amber">Arsip</span> : null}
                  </div>
                </div>
              </div>
              <div className="row-center" style={{ gap: 4 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '4px 6px' }}
                  onClick={() => openEditCategory(cat)}
                  aria-label={`Edit kategori ${cat.name}`}
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '4px 6px' }}
                  onClick={async () => {
                    await setCategoryArchived(cat.id, !cat.archived);
                    showToast(
                      cat.archived ? 'Kategori diaktifkan kembali.' : 'Kategori diarsipkan.',
                      'info',
                    );
                  }}
                  aria-label={cat.archived ? 'Aktifkan kategori' : 'Arsipkan kategori'}
                >
                  {cat.archived ? <RotateCcw size={13} /> : <Archive size={13} />}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Privacy & PWA Install Guide */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <ShieldCheck size={14} /> Privasi & Instalasi PWA
          </h2>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12.5 }}>
          <div className="alert alert-green">
            <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              Tanpa server, tanpa login, tanpa iklan, dan tanpa analytics. Seluruh data keuangan & jadwal Anda tetap di perangkat ini.
            </span>
          </div>
          <div className="row-center" style={{ alignItems: 'flex-start', gap: 8 }}>
            <Smartphone size={16} className="text-muted" style={{ flexShrink: 0, marginTop: 2 }} />
            <div className="text-muted">
              <strong style={{ color: 'var(--fg-default)' }}>Pasang ke Home Screen:</strong>
              <ul style={{ margin: '4px 0 0', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <li><strong>Android (Chrome):</strong> Menu ⋮ → <em>Tambahkan ke layar utama</em> / <em>Install app</em>.</li>
                <li><strong>iPhone (Safari):</strong> Tombol Share → <em>Add to Home Screen</em>.</li>
              </ul>
            </div>
          </div>
          <div className="text-subtle mono-num" style={{ fontSize: 11 }}>
            Ringkasan database: {wallets.length} dompet · {categories.length} kategori · {budgets.length} anggaran · {dailyCheckins.length} check-in Rp0.
          </div>
        </div>
      </section>

      {/* Danger Zone */}
      <section className="card" style={{ borderColor: 'rgba(248, 81, 73, 0.45)' }}>
        <div className="card-header" style={{ background: 'rgba(218, 54, 51, 0.12)', borderBottomColor: 'rgba(248, 81, 73, 0.3)' }}>
          <h2 className="card-title" style={{ color: '#ff7b72' }}>
            <Trash2 size={14} /> Zona Berbahaya
          </h2>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="text-muted" style={{ fontSize: 12.5 }}>
            Mengosongkan seluruh tabel IndexedDB di perangkat ini (jadwal, check-in Rp0, transaksi, dompet, kategori, anggaran, dan pengaturan). Pastikan sudah mengunduh backup JSON terlebih dahulu.
          </div>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              setWipeConfirmText('');
              setWipeModalOpen(true);
            }}
          >
            <Trash2 size={14} /> Hapus Semua Data Lokal
          </button>
        </div>
      </section>

      {/* Category Modal */}
      <Modal
        open={catModalOpen}
        title={editingCat ? 'Edit Kategori' : 'Tambah Kategori'}
        onClose={() => setCatModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setCatModalOpen(false)}>
              Batal
            </button>
            <button type="submit" form="cat-form" className="btn btn-primary">
              Simpan
            </button>
          </>
        }
      >
        <form id="cat-form" className="form-stack" onSubmit={handleSaveCategory}>
          <div className="field">
            <label className="field-label" htmlFor="c-name">
              Nama Kategori
            </label>
            <input
              id="c-name"
              type="text"
              className="input"
              placeholder="Contoh: Kopi, Zakat, Olahraga"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
            />
          </div>
          <div className="field">
            <span className="field-label">Warna</span>
            <div className="swatch-row">
              {CATEGORY_COLOR_OPTIONS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className={`color-swatch ${catColor === hex ? 'selected' : ''}`}
                  style={{ background: hex }}
                  onClick={() => setCatColor(hex)}
                  aria-label={`Pilih warna ${hex}`}
                />
              ))}
            </div>
          </div>
          <div className="field">
            <span className="field-label">Ikon</span>
            <div className="swatch-row">
              {CATEGORY_ICON_OPTIONS.map((iconKey) => (
                <button
                  key={iconKey}
                  type="button"
                  className={`btn btn-icon ${catIcon === iconKey ? 'btn-primary' : ''}`}
                  onClick={() => setCatIcon(iconKey)}
                  aria-label={`Ikon ${iconKey}`}
                >
                  <CategoryIcon name={iconKey} size={15} />
                </button>
              ))}
            </div>
          </div>
        </form>
      </Modal>

      {/* Import Backup Modal */}
      <Modal
        open={Boolean(pendingBackup)}
        title="Konfirmasi Impor Backup JSON"
        onClose={() => setPendingBackup(null)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setPendingBackup(null)}>
              Batal
            </button>
            <button type="button" className="btn btn-primary" onClick={handleConfirmImport}>
              Impor Sekarang
            </button>
          </>
        }
      >
        {pendingBackup ? (
          <div className="form-stack">
            <div className="card card-padded" style={{ background: 'var(--bg-canvas)', fontSize: 12.5 }}>
              <div><strong>Versi Skema:</strong> v{pendingBackup.schemaVersion}</div>
              <div><strong>Tanggal Ekspor:</strong> {formatDisplayDate(pendingBackup.exportedAt.slice(0, 10), 'short')}</div>
              <div className="mono-num" style={{ marginTop: 6, color: 'var(--fg-muted)' }}>
                {pendingBackup.data.transactions.length} transaksi · {pendingBackup.data.schedule_events.length} jadwal · {pendingBackup.data.daily_checkins.length} check-in Rp0 · {pendingBackup.data.wallets.length} dompet · {pendingBackup.data.categories.length} kategori · {pendingBackup.data.budgets.length} anggaran
              </div>
            </div>

            <div className="form-stack">
              <button
                type="button"
                className="quick-menu-card"
                style={{ borderColor: importMode === 'merge' ? 'var(--accent-blue)' : undefined }}
                onClick={() => setImportMode('merge')}
              >
                <span className="quick-menu-title">Gabung (Merge)</span>
                <span className="quick-menu-desc">
                  Mempertahankan data lokal dan menambahkan/memperbarui data berdasarkan UUID.
                </span>
              </button>
              <button
                type="button"
                className="quick-menu-card"
                style={{ borderColor: importMode === 'replace' ? 'var(--accent-red)' : undefined }}
                onClick={() => setImportMode('replace')}
              >
                <span className="quick-menu-title" style={{ color: '#ff7b72' }}>Ganti Semua (Replace)</span>
                <span className="quick-menu-desc">
                  Menghapus semua data lokal saat ini lalu memulihkan penuh dari file backup.
                </span>
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Wipe Confirmation Modal */}
      <Modal
        open={wipeModalOpen}
        title="Hapus Semua Data Lokal"
        onClose={() => setWipeModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setWipeModalOpen(false)}>
              Batal
            </button>
            <button
              type="button"
              className="btn btn-danger-solid"
              disabled={wipeConfirmText.trim().toUpperCase() !== 'HAPUS'}
              onClick={handleWipeAll}
            >
              Ya, Hapus Permanen
            </button>
          </>
        }
      >
        <div className="alert alert-red">
          <Trash2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            Tindakan ini tidak bisa dibatalkan. Semua data IndexedDB lokal akan dikosongkan dan aplikasi kembali ke kondisi awal.
          </span>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="wipe-confirm">
            Ketik <strong>HAPUS</strong> untuk mengonfirmasi
          </label>
          <input
            id="wipe-confirm"
            type="text"
            className="input"
            placeholder="HAPUS"
            value={wipeConfirmText}
            onChange={(e) => setWipeConfirmText(e.target.value)}
          />
        </div>
      </Modal>
    </div>
  );
}
