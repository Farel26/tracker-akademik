# Tracker Akademik — Spesifikasi Implementasi (Fase 1 MVP)

Sumber: PRD v2.0 `/mnt/user-data/uploads/89dd6f0a-PRD_v2.0_Portal_Tracker_Nilai__Jurnal__dan_Checklist_Tugas_SMP_Labschool_Ciracas.pdf` (baca seluruhnya).
Referensi kode yang WAJIB ditiru polanya: `/home/claude/farel26/bina-talenta/apps-script/Code.gs` dan `Index.html`
(Google Apps Script web app, frontend vanilla JS satu file, `google.script.run.api(aksi, token, data)`).

Keputusan yang sudah diambil pemilik (jangan diubah):
- Cakupan: Fase 1 MVP saja (lihat PRD 8.2).
- **Login guru = email + password akun Bina Prestasi** (dibaca dari sheet `Pengguna` spreadsheet Bina Prestasi, persis seperti `aksiLogin_` + `hashBP_` + `akunBP_` di Bina Talenta; tidak menulis apa pun ke Bina Prestasi). Peran `Admin` di BP → peran `admin` di sini; lainnya → `guru`.
- Akun cadangan: `CONFIG.ADMIN_CADANGAN = 'farel.pramudya@smplabscira.sch.id'` dengan PIN acak 6 digit dibuat di `setup()` (hash disimpan di Script Properties `PIN_CADANGAN_HASH`), dicetak ke Logger. Login cadangan memberi peran `admin`.
- **Siswa login = NIS + PIN 6 digit.**
- **Multi-guru, per guru per mapel**: satu baris `00_Konfigurasi` = satu guru × satu mapel (punya KKTP, bobot, privasi sendiri, dan daftar kelas yang diampu). Satu guru boleh punya beberapa konfigurasi (mapel berbeda).
- **Data siswa dari sheet `Siswa` Bina Prestasi** (kolom: ID, NIS, NISN, Nama, Kelas, TA Kelas, Angkatan, Status, Catatan; Status `Dihapus`/non-aktif diabaikan; Kelas bisa "7A", "VII - A", "VII A" → normalisasi ke `7A`). Hanya kelas 7A–7G dan 8A–8D.
- Hosting: Apps Script web app (Execute as Me, Anyone) dibungkus iframe di GitHub Pages, sama seperti Bina Talenta.

## Konstanta
```
CONFIG = {
  APP_NAME: 'Tracker Akademik', APP_SUBTITLE: 'Monitoring Nilai & Tugas', SCHOOL: 'SMP Labschool Ciracas',
  BINA_PRESTASI_ID: '1UfsazaIHGE5rK2u05NxKxb5W7D_7W4bHNqbl935szkc', BINA_PRESTASI_URL: 'https://prestasi.smplabscira.sch.id/',
  DB_ID: '', DB_NAME: 'DB_Tracker_Akademik_Labschool_2026_2027',
  ADMIN_CADANGAN: 'farel.pramudya@smplabscira.sch.id',
  TAHUN_PELAJARAN: '2026/2027', SEMESTER: 'Ganjil',
  SESI_DETIK: 21600, CACHE_MASTER_DETIK: 45, TZ: 'Asia/Jakarta'
}
KELAS = ['7A','7B','7C','7D','7E','7F','7G','8A','8B','8C','8D']
KATEGORI = ['formatif','sumatif','praktik','ats','asas']   // label: Formatif, Sumatif Lingkup Materi, Praktik/Proyek, ATS, ASAS
STATUS = '' | 'T' (Tepat Waktu) | 'L' (Terlambat) | 'B' (Belum Mengumpulkan)
```

## Database (spreadsheet baru, dibuat `setup()`; 9 tab, header PERSIS PRD 4.1 + kolom tambahan di akhir)
1. `00_Konfigurasi`: PRD + tambahan `kelas_diampu` (CSV class_id), `is_deleted`. config_id = `CFG-xxxxxxxx`.
2. `01_Master_Kelas`: PRD. Diisi 11 baris wali kelas PRD 4.2 (class_id=`7A` dst, nama_kelas=`Kelas 7A`, jenjang=`Kelas VII`/`Kelas VIII`, wa kosong, jumlah_siswa_aktif dihitung dari master siswa, status_aktif TRUE).
3. `02_Perangkat_Kelas`: PRD. jabatan: `Ketua Kelas`|`Wakil Ketua`|`PJ Mapel`|`Lainnya`.
4. `03_Master_Siswa`: PRD + tambahan `pin_awal` (PIN asli disimpan sampai siswa menggantinya — untuk dicetak guru/admin; dikosongkan saat siswa ganti PIN). student_id = ID siswa Bina Prestasi. Disinkron dari BP oleh `sinkronSiswa()` (dipanggil `setup()` dan aksi admin `sinkronSiswa`): tambah siswa baru dengan PIN acak, update nama/kelas/nis, nonaktifkan yang hilang. Jangan pernah ubah PIN siswa yang sudah ada. pin_akses_hash = base64(SHA256(SALT|nis|pin)).
5. `04_Master_Tugas`: PRD + tambahan `config_id`, `created_by`, `created_at`. bab_label: `Bab 1`.. atau `Tanpa Bab`. lacak_pengumpulan TRUE/FALSE.
6. `05_Nilai_Pengumpulan`: PRD. Kunci unik (assignment_id, student_id). nilai kosong atau 0–100.
7. `06_Jurnal_Kelas`: PRD + `config_id`, `absensi_json` (`{"S":[student_id],"I":[],"A":[]}`), `is_deleted`. siswa_tidak_hadir = teks ringkas "Nama (S), Nama (A)".
8. `07_Rekap_Cache`: PRD + `config_id` di depan. Satu baris per (config_id, class_id). Diperbarui setiap simpan nilai/tugas/konfigurasi untuk kelas itu.
9. `08_User_Onboarding`: PRD. user_id = email guru atau `S:`+student_id. Baris dibuat saat login pertama.
Semua tulis lewat `LockService` (`kunci_`). Cache master (konfigurasi, kelas, perangkat, siswa) di CacheService 45 detik; hapus cache saat ditulis.

## Mesin kalkulasi (PRD 5.3) — implementasikan identik di backend (`hitungKelas_`) DAN frontend (untuk UI optimistis)
Input: tugas aktif (is_deleted≠TRUE) untuk config+kelas, nilai, cfg {kktp, bm_dihitung_nol, bobot_*}.
Per siswa, per kategori:
- nilai efektif tugas = angka jika diisi; jika kosong & status B & bm_dihitung_nol → 0; selain itu diabaikan.
- Kelompokkan per bab_label; rata-rata tiap bab (hanya tugas dengan nilai efektif). `Tanpa Bab`: setiap tugas = komponen mandiri.
- Rata kategori = rata-rata setara dari semua rata bab terisi + tugas Tanpa Bab terisi. Kosong jika tidak ada.
Nilai Akhir = ROUND(Σ(rata_kategori × bobot) ÷ Σ(bobot kategori yang terisi)); kosong jika tidak ada kategori terisi.
Tuntas jika NA ≥ kktp; `Belum Ada Nilai` jika NA kosong.
Rekap kelas: jumlah_siswa, rata_rata_akhir (rata NA terisi, 1 desimal), tuntas, belum_tuntas, belum_ada_nilai, persen_tuntas (tuntas / siswa dengan NA × 100, bulat), total_belum_mengumpulkan (jumlah sel status B), total_terlambat (status L).
Warna sel: B → merah; nilai < kktp → merah (menang atas kuning); L → kuning; T/nilai → hijau.

## Privasi (WAJIB, PRD 2 & 8.1)
Respons aksi siswa TIDAK BOLEH memuat field nilai, rata-rata, NA, kktp, bobot, catatan_tugas internal, kecuali konfigurasi mapel itu `tampilkan_nilai_siswa=TRUE` (maka sertakan `nilai` tugas dan `nilai_akhir` mapel itu saja). Siswa hanya bisa membaca data student_id miliknya (diambil dari sesi, bukan dari parameter). Status checklist siswa:
- `selesai` : ada nilai dan status ∈ {T, ''} (atau lacak_pengumpulan FALSE dan ada nilai)
- `terlambat`: status L
- `belum`: status B
- `menunggu`: lainnya
catatan_guru siswa hanya dikirim bila catatan_publik TRUE.

## API — `api(aksi, token, data)` → `{ok:true,data}` | `{ok:false,error}`; `SESI_HABIS` bila token kosong/kadaluarsa
Sesi = CacheService `tok_<uuid>` → user `{id, peran:'admin'|'guru'|'siswa', email?, nama, student_id?, class_id?}`.
Publik:
- `config` → {appName, subtitle, school, bpUrl, tahun, semester}
- `login` {email, password} → {token, user, onboarding:bool(sudah selesai?)}  (guru/admin; brute-force limit 5/15 menit per email seperti Bina Talenta)
- `loginSiswa` {nis, pin} → {token, user, onboarding}
Semua peran:
- `logout`, `onboardingSelesai` {}
- `gantiPin` (siswa) {pinLama, pinBaru(6 digit)}
Guru/admin:
- `bootstrap` → {user, kelas:[01_Master_Kelas + jumlah_siswa], konfigurasi:[milik user; admin: semua, dengan flag milik], mapelSaran:[daftar mapel umum SMP], rekap:[07 untuk config user], onboarding}
- `konfigurasiSimpan` {config_id?, mata_pelajaran, kelas_diampu[], kktp, bm_dihitung_nol, bobot_formatif..asas, tampilkan_nilai_siswa} → validasi total bobot = 100, kktp 0–100. Guru hanya boleh ubah miliknya; admin boleh semua. nama_guru/email_guru dari sesi saat membuat.
- `konfigurasiHapus` {config_id} (soft)
- `dashboard` {config_id} → {kpi:{rata_akhir, persen_tuntas, belum_mengumpulkan, terlambat, trenPerKelas:[{class_id, rata}]}, rekap:[per kelas], agregat:{kelas7, kelas8, semua} (baris agregasi dihitung dari jumlah, rata tertimbang jumlah siswa ber-NA), jurnalTerakhir:[...5]}
- `kelas` {config_id, class_id} → {kelas(+wali), cfg, siswa:[{student_id,nis,nama,no_urut,catatan_guru,catatan_publik,pin_awal?}], tugas:[urut], nilai:[{assignment_id,student_id,nilai,status,catatan_tugas}], perangkat:[...], jurnal:[urut tanggal desc], rekap, prioritas:[{student_id,nama,tunggakan,na}] (tunggakan terbanyak atau NA<kktp, maks 10), pengingat:{rencana_pertemuan_berikut, tanggal} dari jurnal terakhir}
- `tugasSimpan` {config_id, assignment_id?, judul_tugas, kategori, bab_label, lacak_pengumpulan, tenggat_waktu, deskripsi_singkat, kelas:[class_id...] (membuat salinan di tiap kelas bila baru)} → tugas
- `tugasHapus` {assignment_id} soft, `tugasPulihkan` {assignment_id}
- `nilaiBatch` {config_id, class_id, items:[{assignment_id, student_id, nilai?, status?, catatan_tugas?}]} — upsert; nilai '' menghapus nilai; jika nilai diisi dan status kosong dan tugas lacak_pengumpulan → status T. Validasi 0–100. Lalu hitung ulang & tulis 07_Rekap_Cache baris itu. Kembalikan {rekap, tersimpan:n, waktu}.
- `catatanSiswaSimpan` {student_id, catatan_guru, catatan_publik}
- `jurnalSimpan` {config_id, class_id, journal_id?, tanggal, jam_ke, pertemuan_ke, bab_materi, ringkasan_kegiatan, catatan_kendala, rencana_pertemuan_berikut, absensi:{S:[],I:[],A:[]}, tugasBaru?:{judul_tugas,kategori,bab_label,tenggat_waktu}} → bila tugasBaru diisi, buat tugas & isi linked_assignment_id. pertemuan_ke default = jumlah jurnal config+kelas + 1.
- `jurnalHapus` {journal_id}
- `jurnalTimeline` {config_id} → semua jurnal config tsb, lintas kelas, untuk membandingkan progres kelas paralel.
- `perangkatSimpan` {class_id, perangkat_id?, jabatan, mata_pelajaran, student_id?, nama_lengkap, no_whatsapp, catatan} ; `perangkatHapus` {perangkat_id}
- `waliSimpan` {class_id, wa_wali_1, wa_wali_2} (nomor dinormalisasi ke 62xxxxxxxx)
- `tunggakan` {config_id, class_ids[]} → {mapel, guru, waktu:'DD/MM/YYYY HH:MM', data:[{class_id, wali, siswa:[{nama, no_urut, tugas:[{judul,bab}]}]}]} — TANPA angka nilai. Dipakai export PDF/Excel/WA.
- `cariSiswa` {q, config_id} → [{student_id,nama,class_id,tunggakan}] (Ctrl+K)
- `pinSiswa` {class_id} → [{nis,nama,pin_awal|'(sudah diganti)'}] untuk cetak kartu PIN (guru yang mengampu kelas itu atau admin)
- `resetPinSiswa` {student_id} → PIN baru (admin, atau guru pengampu kelas)
Admin saja: `sinkronSiswa` → {tambah, ubah, nonaktif}; `diagnostik`.
Siswa:
- `siswaPortal` → {siswa:{nama,class_id,nis}, kelas:{nama, wali}, mapel:[{config_id, mata_pelajaran, nama_guru, pj_mapel?:{nama, wa}, tampilkan_nilai, nilai_akhir? (hanya jika diizinkan), catatan_publik?, ringkasan:{total, selesai, belum, terlambat, menunggu}, tugas:[{assignment_id, judul_tugas, kategori, bab_label, tenggat_waktu, deskripsi_singkat, status_checklist, nilai? (hanya jika diizinkan)}]}]}
- Riwayat Pengumpulan = tugas berstatus selesai/terlambat diurut updated_at desc (sertakan `updated_at` per tugas).

## Frontend (Index.html, satu file, vanilla JS, desain PRD 3 = salin CSS/komponen Bina Talenta: topbar pill navy #0B2A4A + titik kuning #FACC15, hero gradasi #062849→#0A568C dengan filter pill, 4 KPI card mengambang, latar #F3F7FB, font Plus Jakarta Sans, logo base64 dari Bina Talenta)
Layar: Login (tab Guru: email+password BP, tautan lupa password ke Bina Prestasi; tab Siswa: NIS+PIN) →
Guru menu: Dashboard · Kelas & Nilai · Jurnal Kelas · Perangkat Kelas · Pengaturan; kanan: `? Panduan` + akun.
- Belum punya konfigurasi → wizard Pengaturan dulu (pilih mapel, kelas diampu, KKTP, bobot 5 komponen live total 100%, saklar BM=0, saklar tampilkan nilai default OFF).
- Pemilih konfigurasi (mapel) di hero bila >1.
- Dashboard global: hero (eyebrow `SEMESTER GANJIL · 2026/2027 · <MAPEL>`), filter Jenjang/Kelas, 4 KPI (rata NA + sparkline tren antar kelas, % tuntas, belum mengumpulkan, terlambat), tabel rekap per kelas + baris Seluruh Kelas 7 / 8 / Seluruh Kelas + catatan kaki "tunggakan & keterlambatan dihitung per tugas", jurnal terakhir. Klik kelas → Workspace.
- Workspace kelas: sub-tab Ringkasan · Input Nilai · Jurnal · Perangkat.
  - Ringkasan: identitas + wali (tombol WA bila ada nomor), aksi cepat (+ Input Nilai, + Catat Jurnal, Export Belum Mengumpulkan), 4 KPI kelas, widget perangkat (Ketua & PJ mapel + Chat WA), progres per tugas (terkumpul/total), daftar prioritas tindak lanjut, pengingat rencana pertemuan lalu.
  - Input Nilai (gradebook): tabel lebar, kolom No & Nama sticky kiri; header tugas dikelompokkan per kategori/bab; kolom ringkas per kategori + NA + status Tuntas (bisa di-collapse = mode fokus). Sel input: angka 0–100, huruf T/L/B mengatur status, Enter turun, Tab kanan, panah. Paste kolom dari Excel (teks multi-baris) mengisi ke bawah. Autosave debounce 800 ms batch → `nilaiBatch`, indikator "Menyimpan… / Tersimpan hh:mm / Gagal, coba lagi". Pewarnaan sesuai aturan. Per kolom menu: edit tugas, hapus (soft), "Tandai semua kosong → Belum Mengumpulkan", "Isi nilai sama untuk sel kosong". Tombol + Tambah Tugas (modal: nama, kategori, bab, tenggat, lacak, terapkan ke kelas lain yang diampu — checkbox). Baris bawah rata-rata kelas. Klik nama siswa → catatan guru + saklar catatan publik.
  - Jurnal: + Catat Pertemuan (otomatis tanggal hari ini & pertemuan ke-), absensi S/I/A pilih siswa, centang "Ada tugas baru?" → field tugas; daftar kartu jurnal; banner pengingat rencana sebelumnya.
  - Perangkat: daftar + form (pilih siswa dari dropdown kelas), nomor WA wali, tombol Chat WA (wa.me/62…), tombol "Kirim Daftar Tunggakan via WA" → modal pilih penerima, teks template PRD 5.5 (tanpa nilai), tombol Salin & Buka WA.
- Menu Jurnal Kelas global: timeline semua kelas, filter kelas, bandingkan pertemuan terakhir per kelas paralel.
- Menu Perangkat Kelas global: direktori 11 kelas (wali, ketua, wakil, PJ) + export.
- Export Belum Mengumpulkan (modal): cakupan 1 kelas / jenjang / semua; mode Per Kelas→Per Siswa atau Per Tugas; tombol PDF (jsPDF + autotable dari cdnjs), Excel (SheetJS xlsx 0.18.5 jsdelivr seperti Bina Talenta), Salin Teks WA. Cantumkan mapel, guru, "Data per: DD/MM/YYYY HH:MM". Tanpa angka nilai.
- Cetak kartu PIN siswa per kelas (Pengaturan atau Ringkasan kelas) → jendela cetak.
- Ctrl+K pencarian siswa.
- Admin: tombol Sinkron Siswa dari Bina Prestasi di Pengaturan; bisa melihat semua konfigurasi.
Siswa (mobile-first) menu: Checklist Tugas · Riwayat Pengumpulan · Panduan; kartu ringkasan 2×2 (Progres x dari y + bar, Belum Mengumpulkan merah, Terlambat kuning, PJ Mapel), filter Hanya yang Belum / Semua / Sudah Selesai, pengelompokan Mapel → Kategori & Bab, ikon ✓ hijau / ! kuning / ✕ merah / jam abu, belum di urutan teratas; pesan guru (catatan publik); ganti PIN di menu akun.
Onboarding (PRD 7): spotlight tour 6 langkah guru / 3 langkah siswa, Lanjut/Kembali/Lewati, tampil jika onboarding belum selesai, tombol `? Panduan` mengulang. Selesai/Lewati → `onboardingSelesai`.
Responsif: ponsel KPI 2×2, daftar jadi kartu vertikal; gradebook tetap scroll horizontal dalam kontainer.
Semua teks UI bahasa Indonesia, sopan, tanpa emoji dekoratif.
