# Tracker Akademik — Panduan Pasang & Pemeliharaan

## Cara kerja

- Database: Google Spreadsheet `DB_Tracker_Akademik_Labschool_2026_2027` (9 tab, dibuat otomatis oleh `setup()`).
- Akun guru: dibaca dari sheet **Pengguna** Bina Prestasi. Tidak ada yang ditulis ke Bina Prestasi.
  - Lupa atau ganti password dilakukan di Bina Prestasi, lalu otomatis berlaku di sini.
- Data siswa: disalin dari sheet **Siswa** Bina Prestasi (kelas 7A–8D, status aktif).
  - Siswa baru mendapat PIN acak 6 digit. PIN lama tidak pernah berubah saat sinkron.
  - Sinkron ulang: menu Pengaturan → Sinkron Siswa (Admin), atau jalankan `sinkronSiswa` di editor.

## Langkah pasang

1. Buat proyek Apps Script dengan akun yang punya akses ke spreadsheet Bina Prestasi.
2. Tempel `apps-script/Code.gs` ke `Code.gs`, lalu buat file HTML `Index` dan tempel `apps-script/Index.html`.
3. Jalankan fungsi `setup`, izinkan akses. Execution log memuat:
   - link database baru,
   - PIN akun cadangan Admin (`CONFIG.ADMIN_CADANGAN`),
   - jumlah siswa yang tersalin.
4. Deploy → New deployment → Web app. Execute as: **Me**. Who has access: **Anyone**.
5. Tempel URL web app ke `index.html` repo ini (atribut `src` iframe).

## Spreadsheet guru

1. Tambahkan file `Sinkron.gs` ke proyek Apps Script.
2. Jalankan `siapkanSheetGuru` dari editor, izinkan akses Drive & trigger. Fungsi ini:
   - membuat Sheet untuk setiap pengaturan mapel yang belum punya, di folder "Tracker Akademik — Spreadsheet Guru",
   - membagikannya (edit) ke email guru,
   - memasang sinkron berkala 10 menit (`sinkronSemuaSheet`).
   Bila waktu habis sebelum semua selesai, jalankan lagi; yang sudah ada tidak dibuat ulang.
3. Pengaturan mapel baru otomatis mendapat Sheet saat disimpan di web.

## Mengubah kode

Setelah `Code.gs` atau `Index.html` diubah: **Deploy → Manage deployments → Edit → Version: New version → Deploy**. URL tetap sama.

## Akun cadangan Admin

Email `CONFIG.ADMIN_CADANGAN` + PIN dari Execution log `setup`. Dipakai kalau Bina Prestasi tidak bisa diakses.

## Privasi nilai

- Default, siswa tidak melihat angka nilai. Server membuang semua angka sebelum respons dikirim.
- Guru bisa mengizinkan per mapel di Pengaturan (Tampilkan Angka Nilai ke Siswa).

## Tes

```
node test/run.js                 # 64 tes backend
node test/bridge/server.js       # backend asli + data palsu di http://localhost
python3 test/bridge/e2e.py       # uji end-to-end Playwright
```
