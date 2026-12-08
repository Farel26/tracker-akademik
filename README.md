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

## Fitur Fase 2

- **Impor dari Excel**: membaca file Tracker Nilai lama (format kode `S:1`/`P:1`/`PK`, maupun tabel biasa), mencocokkan siswa lewat NIS/nama, membuat tugas beserta nilai dan status pengumpulan.
- **Export Buku Nilai (.xlsx)**: sheet Pengaturan, Rekap (dengan agregat Kelas 7/8/Seluruh), dan satu tab per kelas lengkap dengan rata-rata, nilai akhir, dan status tuntas.
- **Export Rekap Jurnal Kelas** (PDF/Excel) per kelas, jenjang, atau semua; per bulan atau semester.

## Spreadsheet guru (sinkron dua arah)

- Setiap pengaturan mapel guru punya satu Google Sheet berformat **Tracker Nilai** (Pengaturan, Rekap, tab per kelas, rumus otomatis), dibagikan ke email guru.
- Isian di web langsung ditulis ke Sheet. Isian di Sheet ditarik ke web saat web dibuka dan setiap 10 menit.
- Tugas baru boleh ditambah dari web atau dari Sheet (kode baris 6: `F:1`, `S:1`, `P:1`, `ATS`, `ASAS`). Hapus tugas lewat web.
- Rumus Nilai Akhir di Sheet diuji silang dan hasilnya sama dengan perhitungan web.

## Isi repo

| File | Fungsi |
|---|---|
| `index.html` | Pembungkus GitHub Pages yang memuat aplikasi Apps Script |
| `apps-script/Code.gs` | Backend Google Apps Script (database 9 tab, API, kalkulasi, keamanan) |
| `apps-script/Index.html` | Tampilan aplikasi |
| `apps-script/Sinkron.gs` | Sinkron dua arah Spreadsheet guru <-> web |
| `PANDUAN.md` | Cara pasang & pemeliharaan |
| `SPEC.md` | Spesifikasi teknis & kontrak API |
| `test/` | Tes otomatis (`node test/run.js`) dan uji end-to-end dengan data palsu |

Data siswa dan nilai tidak disimpan di repo ini. Semuanya ada di Google Sheet sekolah.
