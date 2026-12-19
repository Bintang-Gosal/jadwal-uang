# JadwalUang — PWA Lokal Gratis (v1)

Progressive Web App (*offline-first*) bergaya **GitHub Dark Mode** untuk mengelola kalender internal, checklist harian, **grid keaktifan 7×7 (49 hari terakhir)**, serta pencatatan keuangan dalam **IDR bulat** secara 100% lokal di perangkat (IndexedDB / Dexie).

## Fitur Utama

- **100% Lokal & Privat:** Tidak ada server, akun, login, iklan, maupun *analytics*.
- **GitHub Dark Mode:** Palet Primer Dark (`#0d1117`, `#161b22`, `#30363d`) dengan aksen hijau & teal.
- **Grid Keaktifan 7×7 (49 hari terakhir):**
  - Abu-abu: Kosong (belum diisi)
  - Biru muda / Teal: **Tercatat Rp0 (No Spend Day)** — tombol *"Hari ini Rp0 / Sudah cek"*
  - Hijau sedang: Aktif ringan (1 kategori aktivitas)
  - Hijau pekat: Aktif lengkap (uang + jadwal/checklist selesai)
  - Mencatat pengeluaran di hari Rp0 otomatis mengabaikan status `is_no_spend` dan mengubah kotak menjadi hijau.
- **Kalender Internal & Pengulangan:** Tampilan bulanan dan agenda 30 hari, dengan pengulangan harian/mingguan/bulanan/tahunan serta edit/hapus *"kejadian ini saja"*, *"ini dan seterusnya"*, atau *"seluruh rangkaian"*.
- **Keuangan IDR Bulat:** Multi-dompet (tunai/bank/e-wallet), transfer antardompet (tidak dihitung sebagai pengeluaran), filter riwayat, serta anggaran bulanan total & per kategori tanpa *rollover*.
- **Backup & Keamanan:** Ekspor/impor JSON berversi (validasi Zod, mode **Gabung** atau **Ganti**), ekspor CSV keuangan, izin *persistent storage*, dan tombol **Hapus Semua Data Lokal**.

## Menjalankan di Komputer Lokal

Pastikan **Node.js 20+** sudah terpasang, lalu jalankan:

```powershell
cd jadwal-uang
npm install
npm run dev
```

Perintah lainnya:

```powershell
npm run typecheck   # Cek tipe TypeScript strict
npm test            # Jalankan unit test Vitest
npm run build       # Build produksi PWA ke folder dist/
```

## Deploy ke GitHub Pages

Proyek ini sudah dikonfigurasi dengan `base: '/jadwal-uang/'` di `vite.config.ts` dan workflow GitHub Actions di `.github/workflows/deploy.yml`.

1. Buat repositori publik baru di GitHub bernama `jadwal-uang`.
2. Push seluruh isi folder ini ke branch `main`:
   ```powershell
   git init
   git add .
   git commit -m "feat: initial JadwalUang PWA v1"
   git branch -M main
   git remote add origin https://github.com/<USERNAME>/jadwal-uang.git
   git push -u origin main
   ```
3. Di GitHub → **Settings → Pages → Build and deployment → Source**, pilih **GitHub Actions**.
4. Setelah workflow selesai, buka `https://<USERNAME>.github.io/jadwal-uang/` di Chrome Android atau Safari iPhone lalu pilih **Add to Home Screen**.

> Jika nama repositori berbeda dari `jadwal-uang`, sesuaikan `VITE_BASE_PATH` di `.github/workflows/deploy.yml` dan `vite.config.ts`.
