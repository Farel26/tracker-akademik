# Tracker Akademik — SMP Labschool Ciracas

Portal nilai, jurnal kelas, dan checklist tugas siswa untuk kelas 7A–7G dan 8A–8D (PRD v2.0, Fase 1 MVP).

**Buka aplikasi:** https://farel26.github.io/tracker-akademik/

## Login

- **Guru:** email dan password akun **Bina Prestasi** (prestasi.smplabscira.sch.id). Admin Bina Prestasi menjadi Admin di sini.
- **Siswa:** NIS + PIN 6 digit. PIN dicetak guru lewat menu Pengaturan → Kartu PIN.

## Fitur Fase 1

- Dashboard global dan dashboard per kelas (rekap tuntas, tunggakan, keterlambatan).
- Buku nilai grid secepat Excel: Enter/Tab/panah, huruf T/L/B, tempel kolom dari Excel, simpan otomatis.
- Nilai akhir otomatis: rata-rata per bab, bobot 5 komponen dinamis, KKTP, pewarnaan otomatis.
- Pengaturan per guru per mapel (KKTP, bobot, kebijakan nilai 0, privasi nilai).
- Jurnal kelas (absensi S/I/A, tugas baru, pengingat rencana pertemuan).
- Perangkat kelas dan Chat WA 1 klik, draf pengingat tunggakan via WA.
- Export Daftar Belum Mengumpulkan (PDF, Excel, salin teks WA), tanpa angka nilai.
- Portal siswa checklist: angka nilai **tidak dikirim** dari server kecuali guru mengizinkan.
- Tutorial interaktif saat pertama login.

## Isi repo

| File | Fungsi |
|---|---|
| `index.html` | Pembungkus GitHub Pages yang memuat aplikasi Apps Script |
| `apps-script/Code.gs` | Backend Google Apps Script (database 9 tab, API, kalkulasi, keamanan) |
| `apps-script/Index.html` | Tampilan aplikasi |
| `PANDUAN.md` | Cara pasang & pemeliharaan |
| `SPEC.md` | Spesifikasi teknis & kontrak API |
| `test/` | Tes otomatis (`node test/run.js`) dan uji end-to-end dengan data palsu |

Data siswa dan nilai tidak disimpan di repo ini. Semuanya ada di Google Sheet sekolah.
