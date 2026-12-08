/**
 * =====================================================================
 *  TRACKER AKADEMIK — Monitoring Nilai & Tugas, SMP Labschool Ciracas
 *  Backend Google Apps Script (Code.gs)
 * ---------------------------------------------------------------------
 *  - Login guru   : email + password akun Bina Prestasi (sheet "Pengguna",
 *                   hanya DIBACA). Akun cadangan admin memakai PIN dari setup().
 *  - Login siswa  : NIS + PIN 6 digit (master siswa disinkron dari sheet
 *                   "Siswa" Bina Prestasi oleh sinkronSiswa()).
 *  - Database     : spreadsheet baru (9 tab) dibuat oleh setup().
 *  - Privasi      : respons siswa TIDAK memuat angka nilai kecuali guru
 *                   mengaktifkan tampilkan_nilai_siswa pada mapel itu.
 *
 *  Cara pasang: tempel file ini + Index.html, jalankan setup() sekali,
 *  lalu Deploy > Web app (Execute as: Me, Who has access: Anyone).
 *  Kontrak API: lihat SPEC.md (api(aksi, token, data)).
 * =====================================================================
 */

var CONFIG = {
  APP_NAME: 'Tracker Akademik',
  APP_SUBTITLE: 'Monitoring Nilai & Tugas',
  SCHOOL: 'SMP Labschool Ciracas',
  BINA_PRESTASI_ID: '1UfsazaIHGE5rK2u05NxKxb5W7D_7W4bHNqbl935szkc',
  BINA_PRESTASI_URL: 'https://prestasi.smplabscira.sch.id/',
  DB_ID: '',                 // kosongkan: setup() membuat database baru & menyimpan ID-nya
  DB_NAME: 'DB_Tracker_Akademik_Labschool_2026_2027',
  ADMIN_CADANGAN: 'farel.pramudya@smplabscira.sch.id',
  TAHUN_PELAJARAN: '2026/2027',
  SEMESTER: 'Ganjil',
  SESI_DETIK: 21600,         // login berlaku 6 jam
  CACHE_MASTER_DETIK: 45,    // cache data master (konfigurasi, kelas, perangkat, siswa)
  TZ: 'Asia/Jakarta'
};

var KELAS = ['7A', '7B', '7C', '7D', '7E', '7F', '7G', '8A', '8B', '8C', '8D'];
var KATEGORI = ['formatif', 'sumatif', 'praktik', 'ats', 'asas'];
var LABEL_KATEGORI = { formatif: 'Formatif', sumatif: 'Sumatif Lingkup Materi', praktik: 'Praktik/Proyek', ats: 'ATS', asas: 'ASAS' };
var STATUS_VALID = ['', 'T', 'L', 'B'];       // T = Tepat Waktu, L = Terlambat, B = Belum Mengumpulkan
var TANPA_BAB = 'Tanpa Bab';
var JABATAN = ['Ketua Kelas', 'Wakil Ketua', 'PJ Mapel', 'Lainnya'];

var MAPEL_SARAN = ['Pendidikan Agama Islam dan Budi Pekerti', 'Pendidikan Pancasila', 'Bahasa Indonesia', 'Matematika',
  'Ilmu Pengetahuan Alam', 'Ilmu Pengetahuan Sosial', 'Bahasa Inggris', 'Pendidikan Jasmani, Olahraga, dan Kesehatan',
  'Informatika', 'Seni Rupa', 'Seni Musik', 'Seni Teater', 'Prakarya', 'Bahasa Arab', 'Bahasa Jepang', 'Bimbingan dan Konseling'];

/** 9 tab database. Header persis PRD 4.1 + kolom tambahan di akhir (kecuali 07: config_id di depan). */
var SKEMA = {
  '00_Konfigurasi': ['config_id', 'nama_sekolah', 'tahun_pelajaran', 'semester', 'mata_pelajaran', 'nama_guru', 'email_guru',
    'kktp', 'bm_dihitung_nol', 'bobot_formatif', 'bobot_sumatif', 'bobot_praktik', 'bobot_ats', 'bobot_asas',
    'tampilkan_nilai_siswa', 'updated_at', 'kelas_diampu', 'is_deleted', 'sheet_id', 'sheet_url'],
  '01_Master_Kelas': ['class_id', 'nama_kelas', 'jenjang', 'wali_kelas_1', 'wa_wali_1', 'wali_kelas_2', 'wa_wali_2',
    'jumlah_siswa_aktif', 'status_aktif'],
  '02_Perangkat_Kelas': ['perangkat_id', 'class_id', 'jabatan', 'mata_pelajaran', 'student_id', 'nama_lengkap', 'no_whatsapp',
    'catatan', 'updated_by', 'updated_at'],
  '03_Master_Siswa': ['student_id', 'nis', 'nama_lengkap', 'class_id', 'no_urut', 'pin_akses_hash', 'catatan_guru',
    'catatan_publik', 'status_aktif', 'pin_awal'],
  '04_Master_Tugas': ['assignment_id', 'class_id', 'mata_pelajaran', 'judul_tugas', 'kategori', 'bab_label', 'lacak_pengumpulan',
    'tenggat_waktu', 'deskripsi_singkat', 'urutan', 'is_deleted', 'config_id', 'created_by', 'created_at'],
  '05_Nilai_Pengumpulan': ['grade_id', 'assignment_id', 'class_id', 'student_id', 'nilai', 'status_pengumpulan', 'catatan_tugas',
    'updated_by', 'updated_at'],
  '06_Jurnal_Kelas': ['journal_id', 'class_id', 'mata_pelajaran', 'tanggal', 'jam_ke', 'pertemuan_ke', 'bab_materi',
    'ringkasan_kegiatan', 'linked_assignment_id', 'siswa_tidak_hadir', 'catatan_kendala', 'rencana_pertemuan_berikut',
    'created_by', 'updated_at', 'config_id', 'absensi_json', 'is_deleted'],
  '07_Rekap_Cache': ['config_id', 'class_id', 'jumlah_siswa', 'rata_rata_akhir', 'tuntas', 'belum_tuntas', 'belum_ada_nilai',
    'persen_tuntas', 'total_belum_mengumpulkan', 'total_terlambat', 'last_synced'],
  '08_User_Onboarding': ['user_id', 'role', 'identifier', 'nama', 'has_completed_onboarding', 'last_login_at']
};

/** Data awal 01_Master_Kelas (PRD 4.2): [class_id, wali 1, wali 2]. */
var WALI_AWAL = [
  ['7A', 'Nur Fadilah Zahidah, M.Pd.', 'Sulton Ibrahim, S.Pd.'],
  ['7B', 'Bayu Irawan, S.Pd., Gr.', 'Aksal Ramadhan, S.Pd., Gr.'],
  ['7C', 'Ujang Azwar, S.Pd., M.Ak.', 'Ardiansyah Sanusi, S.Pd.'],
  ['7D', 'Adzra Kholwa, S.Pd.', 'Aditya Trilaksono, S.Pd.'],
  ['7E', 'Ahmad Yazid Noval, S.Pd.', 'Yunita Hirmania, S.Pd.'],
  ['7F', 'Aris Mayadih, S.Pd.', 'Marcellino Danu Ega, S.Pd., Gr.'],
  ['7G', 'Alif Fadli, S.Pd., Gr.', 'Gleen Dani Caesar Hutasoit, S.Pd.'],
  ['8A', 'Riyan Sah Putra, S.Pd., Gr.', 'Jihan Maulida Fadhilah, S.Pd.'],
  ['8B', 'Septa Kurnia Sari, S.Pd., Gr.', ''],
  ['8C', 'Farhan Imanullah, S.Pd., Gr.', 'Tsaniya Sholihah, M.Pd.'],
  ['8D', 'Nurul Sakinah, S.Pd., Gr.', '']
];

/* =================================================================== *
 *  ENTRY POINT
 * =================================================================== */

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(CONFIG.APP_NAME + ' — ' + CONFIG.SCHOOL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

var SISWA_ = ['siswa'];
var GURU_ = ['guru', 'admin'];
var ADMIN_ = ['admin'];
var SEMUA_ = ['guru', 'admin', 'siswa'];

/** Daftar aksi: [fungsi, peran yang boleh memanggil]. */
var AKSI_ = {
  logout: [aksiLogout_, SEMUA_],
  onboardingSelesai: [aksiOnboardingSelesai_, SEMUA_],
  gantiPin: [aksiGantiPin_, SISWA_],
  bootstrap: [aksiBootstrap_, GURU_],
  konfigurasiSimpan: [aksiKonfigurasiSimpan_, GURU_],
  konfigurasiHapus: [aksiKonfigurasiHapus_, GURU_],
  dashboard: [aksiDashboard_, GURU_],
  kelas: [aksiKelas_, GURU_],
  tugasSimpan: [aksiTugasSimpan_, GURU_],
  tugasHapus: [aksiTugasHapus_, GURU_],
  tugasPulihkan: [aksiTugasPulihkan_, GURU_],
  nilaiBatch: [aksiNilaiBatch_, GURU_],
  catatanSiswaSimpan: [aksiCatatanSiswaSimpan_, GURU_],
  jurnalSimpan: [aksiJurnalSimpan_, GURU_],
  jurnalHapus: [aksiJurnalHapus_, GURU_],
  jurnalTimeline: [aksiJurnalTimeline_, GURU_],
  perangkatSimpan: [aksiPerangkatSimpan_, GURU_],
  perangkatHapus: [aksiPerangkatHapus_, GURU_],
  perangkatSemua: [aksiPerangkatSemua_, GURU_],
  waliSimpan: [aksiWaliSimpan_, GURU_],
  tunggakan: [aksiTunggakan_, GURU_],
  cariSiswa: [aksiCariSiswa_, GURU_],
  pinSiswa: [aksiPinSiswa_, GURU_],
  resetPinSiswa: [aksiResetPinSiswa_, GURU_],
  sinkronSiswa: [aksiSinkronSiswa_, ADMIN_],
  diagnostik: [aksiDiagnostik_, ADMIN_],
  siswaPortal: [aksiSiswaPortal_, SISWA_],
  bukuNilai: [aksiBukuNilai_, GURU_],
  imporNilai: [aksiImporNilai_, GURU_],
  sheetSinkron: [function (u, d) { return aksiSheetSinkron_(u, d); }, GURU_]
};

/** Satu pintu untuk semua panggilan dari frontend: google.script.run.api(aksi, token, data) */
function api(aksi, token, data) {
  try {
    data = data || {};
    if (aksi === 'config') return ok_(configPublik_());
    if (aksi === 'login') return ok_(aksiLogin_(data));
    if (aksi === 'loginSiswa') return ok_(aksiLoginSiswa_(data));
    var user = wajibLogin_(token);
    var def = AKSI_[aksi];
    if (!def) throw new Error('Aksi tidak dikenal: ' + aksi);
    if (def[1].indexOf(user.peran) < 0) throw new Error('Anda tidak berwenang untuk aksi ini.');
    var kait = (typeof KAIT_SINKRON !== 'undefined') ? KAIT_SINKRON[aksi] : null;
    if (kait && kait.sebelum) sinkronAman_(aksi + ':sebelum', function () { kait.sebelum(user, data); });
    var hasil = def[0](user, data, token);
    if (kait && kait.sesudah) sinkronAman_(aksi + ':sesudah', function () { kait.sesudah(user, data, hasil); });
    return ok_(hasil);
  } catch (e) {
    return { ok: false, error: (e && e.message) ? e.message : String(e) };
  }
}

/* =================================================================== *
 *  SETUP (jalankan sekali dari editor Apps Script)
 * =================================================================== */

function setup() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SALT')) props.setProperty('SALT', Utilities.getUuid());

  var dbId = CONFIG.DB_ID || props.getProperty('DB_ID');
  var ss;
  if (dbId) {
    ss = SpreadsheetApp.openById(dbId);
  } else {
    ss = SpreadsheetApp.create(CONFIG.DB_NAME);
    props.setProperty('DB_ID', ss.getId());
  }

  Object.keys(SKEMA).forEach(function (nama) {
    var sh = ss.getSheetByName(nama);
    if (!sh) sh = ss.insertSheet(nama);
    var kolom = SKEMA[nama];
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, sh.getMaxRows(), kolom.length).setNumberFormat('@');
      sh.getRange(1, 1, 1, kolom.length).setValues([kolom]).setFontWeight('bold');
      sh.setFrozenRows(1);
    } else {
      var ada = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(String);
      var kurang = kolom.filter(function (k) { return ada.indexOf(k) < 0; });
      if (kurang.length) sh.getRange(1, ada.length + 1, 1, kurang.length).setValues([kurang]).setFontWeight('bold');
    }
  });
  var bawaan = ss.getSheetByName('Sheet1') || ss.getSheetByName('Lembar1');
  if (bawaan && ss.getSheets().length > 1) ss.deleteSheet(bawaan);

  // Seed 01_Master_Kelas (11 kelas + wali kelas, PRD 4.2)
  var tKelas = tabel_('01_Master_Kelas', ss);
  if (tKelas.rows.length === 0) {
    var baris = WALI_AWAL.map(function (w) {
      return barisDari_(tKelas, {
        class_id: w[0], nama_kelas: 'Kelas ' + w[0], jenjang: w[0].charAt(0) === '7' ? 'Kelas VII' : 'Kelas VIII',
        wali_kelas_1: w[1], wa_wali_1: '', wali_kelas_2: w[2], wa_wali_2: '', jumlah_siswa_aktif: 0, status_aktif: 'TRUE'
      });
    });
    tKelas.sh.getRange(2, 1, baris.length, tKelas.h.length).setValues(baris);
  }
  bersihCache_();

  // Sinkron siswa dari Bina Prestasi (PIN acak untuk siswa baru)
  var sinkron = sinkronSiswa();

  // Akun cadangan admin
  var pesan = 'Database: ' + ss.getUrl();
  if (!props.getProperty('PIN_CADANGAN_HASH')) {
    var pin = pinAcak_();
    props.setProperty('PIN_CADANGAN_HASH', hashAkses_(CONFIG.ADMIN_CADANGAN, pin));
    pesan += '\nAkun cadangan admin: ' + CONFIG.ADMIN_CADANGAN + '  PIN: ' + pin + '  (catat PIN ini; tidak ditampilkan lagi)';
  } else {
    pesan += '\nAkun cadangan admin: ' + CONFIG.ADMIN_CADANGAN + '  (PIN sudah dibuat sebelumnya)';
  }
  pesan += '\nSiswa aktif tersinkron dari Bina Prestasi: ' + sinkron.aktif;
  Logger.log(pesan);
  return pesan;
}

/** Fungsi yang bisa dijalankan langsung dari editor: sinkron master siswa dari Bina Prestasi. */
function sinkronSiswa() {
  var h = sinkronSiswaInti_();
  Logger.log('Sinkron siswa: tambah=' + h.tambah + ', ubah=' + h.ubah + ', nonaktif=' + h.nonaktif + ', aktif=' + h.aktif);
  return h;
}

/* =================================================================== *
 *  UTILITAS SHEET
 * =================================================================== */

function db_() {
  var id = CONFIG.DB_ID || PropertiesService.getScriptProperties().getProperty('DB_ID');
  if (!id) throw new Error('Database belum dibuat. Jalankan fungsi setup() di editor Apps Script.');
  return SpreadsheetApp.openById(id);
}

function bp_() { return SpreadsheetApp.openById(CONFIG.BINA_PRESTASI_ID); }

/** Baca sheet menjadi array objek (kunci = judul kolom). Satu kali getDataRange per pemanggilan. */
function tabel_(nama, ss) {
  ss = ss || db_();
  var sh = ss.getSheetByName(nama);
  if (!sh) throw new Error('Sheet "' + nama + '" tidak ditemukan.');
  var v = sh.getDataRange().getValues();
  var h = (v[0] || []).map(function (x) { return String(x).trim(); });
  var rows = [];
  for (var i = 1; i < v.length; i++) {
    var kosong = true;
    var o = { _row: i + 1 };
    for (var j = 0; j < h.length; j++) {
      if (!h[j]) continue;
      var s = teks_(v[i][j]);
      if (s !== '') kosong = false;
      o[h[j]] = s;
    }
    if (!kosong) rows.push(o);
  }
  return { sh: sh, h: h, rows: rows, v: v };
}

/** Data master yang jarang berubah: di-cache CACHE_MASTER_DETIK detik (format ringkas agar muat < 100 KB). */
function master_(nama) {
  var cache = CacheService.getScriptCache();
  var kunci = 'm_' + nama;
  var c = cache.get(kunci);
  if (c) {
    try {
      var o = JSON.parse(c);
      return {
        h: o.h, rows: o.r.map(function (a) {
          var r = { _row: a[0] };
          for (var j = 0; j < o.h.length; j++) r[o.h[j]] = a[j + 1];
          return r;
        })
      };
    } catch (e) { }
  }
  var t = tabel_(nama);
  var arr = t.rows.map(function (r) {
    var a = [r._row];
    for (var j = 0; j < t.h.length; j++) a.push(r[t.h[j]] == null ? '' : r[t.h[j]]);
    return a;
  });
  try { cache.put(kunci, JSON.stringify({ h: t.h, r: arr }), CONFIG.CACHE_MASTER_DETIK); } catch (e) { }
  return { h: t.h, rows: t.rows };
}

/** Hapus cache master (semua, atau yang disebut). Panggil setiap selesai menulis ke tab master. */
function bersihCache_() {
  var cache = CacheService.getScriptCache();
  var daftarNama = arguments.length ? Array.prototype.slice.call(arguments) :
    ['00_Konfigurasi', '01_Master_Kelas', '02_Perangkat_Kelas', '03_Master_Siswa'];
  daftarNama.forEach(function (n) { cache.remove('m_' + n); });
}

function barisDari_(t, obj) { return t.h.map(function (k) { return obj[k] == null ? '' : obj[k]; }); }
function tambah_(t, obj) { t.sh.appendRow(barisDari_(t, obj)); }
function ubah_(t, rowNo, obj) { t.sh.getRange(rowNo, 1, 1, t.h.length).setValues([barisDari_(t, obj)]); }

/** Tambah banyak baris sekaligus (satu setValues); objek juga dimasukkan ke t.rows. */
function tambahBanyak_(t, objs) {
  if (!objs.length) return;
  var awal = t.sh.getLastRow() + 1;
  t.sh.getRange(awal, 1, objs.length, t.h.length).setValues(objs.map(function (o) { return barisDari_(t, o); }));
  objs.forEach(function (o, i) { o._row = awal + i; t.rows.push(o); if (t.v) t.v[o._row - 1] = barisDari_(t, o); });
}

/**
 * Tulis perubahan baris dengan sesedikit mungkin panggilan: baris yang berdekatan (selisih <= 40)
 * digabung menjadi satu blok setValues; baris baru di-append sekali.
 */
function tulisBaris_(t, ubahan, baru) {
  ubahan = (ubahan || []).slice().sort(function (a, b) { return a._row - b._row; });
  var runs = [], peta = {};
  ubahan.forEach(function (o) {
    peta[o._row] = o;
    var last = runs[runs.length - 1];
    if (last && o._row - last.akhir <= 40) last.akhir = o._row; else runs.push({ awal: o._row, akhir: o._row });
  });
  runs.forEach(function (run) {
    var blok = [];
    for (var r = run.awal; r <= run.akhir; r++) blok.push(peta[r] ? barisDari_(t, peta[r]) : t.v[r - 1]);
    t.sh.getRange(run.awal, 1, blok.length, t.h.length).setValues(blok);
  });
  if (baru && baru.length) tambahBanyak_(t, baru);
}

/** Ubah sel jadi string. Tanggal → yyyy-MM-dd, jam → HH:mm. */
function teks_(x) {
  if (x === null || x === undefined) return '';
  if (Object.prototype.toString.call(x) === '[object Date]') {
    if (isNaN(x.getTime())) return '';
    if (x.getFullYear() < 1900) return Utilities.formatDate(x, CONFIG.TZ, 'HH:mm');
    var jam = Utilities.formatDate(x, CONFIG.TZ, 'HH:mm:ss');
    return jam === '00:00:00' ? Utilities.formatDate(x, CONFIG.TZ, 'yyyy-MM-dd')
      : Utilities.formatDate(x, CONFIG.TZ, "yyyy-MM-dd'T'HH:mm:ss");
  }
  return String(x).trim();
}

function tanggalIso_(s) {
  s = String(s || '').trim();
  if (!s) return '';
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/); // dd/mm/yyyy
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return '';
}

function hariIni_() { return Utilities.formatDate(new Date(), CONFIG.TZ, 'yyyy-MM-dd'); }
function sekarang_() { return Utilities.formatDate(new Date(), CONFIG.TZ, "yyyy-MM-dd'T'HH:mm:ss"); }
function idPendek_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase(); }
function pinAcak_() { return String(Math.floor(100000 + Math.random() * 900000)); }
function ok_(data) { return { ok: true, data: data }; }
function daftar_(s) { return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(String); }
function ya_(s) { return /^(ya|y|yes|true|1)$/i.test(String(s == null ? '' : s).trim()); }
function boolTeks_(b) { return b ? 'TRUE' : 'FALSE'; }
function jsonAman_(t, awal) { try { return t ? JSON.parse(t) : awal; } catch (e) { return awal; } }

function normal_(s) {
  s = String(s || '');
  if (s.normalize) s = s.normalize('NFKD');
  return s.toLowerCase().replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Angka dari teks/angka ("85,5" → 85.5). Kosong/tidak valid → NaN. */
function angka_(x) {
  if (typeof x === 'number') return x;
  var s = String(x == null ? '' : x).trim().replace(',', '.');
  if (s === '') return NaN;
  return isFinite(Number(s)) ? Number(s) : NaN;
}
function bulat1_(x) { return Math.round(x * 10 + 1e-9) / 10; }
function bulat2_(x) { return Math.round(x * 100 + 1e-9) / 100; }

/** "7A" / "VII - A" / "VII A" / "VIIA" / "8 b" → "7A" / "8B". Di luar 7A–8D → ''. */
function kelasKode_(k) {
  var s = String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  var m = s.match(/^(VIII|VII|IX|7|8|9)([A-Z])$/);
  if (!m) return '';
  var peta = { VII: '7', VIII: '8', IX: '9', '7': '7', '8': '8', '9': '9' };
  var kode = peta[m[1]] + m[2];
  return KELAS.indexOf(kode) >= 0 ? kode : '';
}

/** Nomor WhatsApp → 62xxxxxxxxxx. Kosong → ''. Tidak valid → galat. */
function waNormal_(s) {
  var asli = String(s == null ? '' : s).trim();
  if (!asli) return '';
  var d = asli.replace(/\D/g, '');
  if (!d) throw new Error('Nomor WhatsApp tidak valid: ' + s);
  if (d.indexOf('62') === 0) { /* sudah 62 */ }
  else if (d.charAt(0) === '0') d = '62' + d.slice(1);
  else if (d.charAt(0) === '8') d = '62' + d;
  if (!/^62\d{8,13}$/.test(d)) throw new Error('Nomor WhatsApp tidak valid: ' + s);
  return d;
}

function kunci_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/* =================================================================== *
 *  AUTENTIKASI
 * =================================================================== */

function configPublik_() {
  return { appName: CONFIG.APP_NAME, subtitle: CONFIG.APP_SUBTITLE, school: CONFIG.SCHOOL, bpUrl: CONFIG.BINA_PRESTASI_URL,
    tahun: CONFIG.TAHUN_PELAJARAN, semester: CONFIG.SEMESTER };
}

/** Hash akses lokal (PIN siswa & PIN cadangan): base64(SHA256(SALT|kunci|pin)). */
function hashAkses_(kunci, pin) {
  var salt = PropertiesService.getScriptProperties().getProperty('SALT') || '';
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + String(kunci).toLowerCase() + '|' + String(pin));
  return Utilities.base64Encode(raw);
}

/** Hash password versi Bina Prestasi: x = H(salt + ':' + pw), lalu 300x x = H(x + salt); H = base64url(SHA-256). */
function hashBP_(pw, salt) {
  var h = function (t) {
    return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, t, Utilities.Charset.UTF_8));
  };
  var x = h(salt + ':' + pw);
  for (var i = 0; i < 300; i++) x = h(x + salt);
  return x;
}

/** Akun guru di sheet Pengguna Bina Prestasi (hanya dibaca). */
function akunBP_(email) {
  try {
    return tabel_('Pengguna', bp_()).rows.filter(function (x) { return String(x['Email']).trim().toLowerCase() === email; })[0] || null;
  } catch (e) { return null; }
}

function buatSesi_(user) {
  var token = Utilities.getUuid();
  CacheService.getScriptCache().put('tok_' + token, JSON.stringify(user), CONFIG.SESI_DETIK);
  return token;
}

function wajibLogin_(token) {
  if (!token) throw new Error('SESI_HABIS');
  var s = CacheService.getScriptCache().get('tok_' + token);
  if (!s) throw new Error('SESI_HABIS');
  return JSON.parse(s);
}

/** Catat login di 08_User_Onboarding (buat baris bila belum ada). Mengembalikan true bila onboarding sudah selesai. */
function catatLogin_(user, identifier) {
  return kunci_(function () {
    var t = tabel_('08_User_Onboarding');
    var r = t.rows.filter(function (x) { return x.user_id === user.id; })[0];
    var now = sekarang_();
    if (r) {
      r.role = user.peran; r.nama = user.nama; r.identifier = identifier; r.last_login_at = now;
      ubah_(t, r._row, r);
      return ya_(r.has_completed_onboarding);
    }
    tambah_(t, { user_id: user.id, role: user.peran, identifier: identifier, nama: user.nama,
      has_completed_onboarding: 'FALSE', last_login_at: now });
    return false;
  });
}

function aksiLogin_(d) {
  var email = String(d.email || '').trim().toLowerCase();
  var pw = String(d.password || '');
  if (!email || !pw) throw new Error('Isi email dan password.');
  var cache = CacheService.getScriptCache();
  var kGagal = 'gagal_' + email;
  var gagal = parseInt(cache.get(kGagal) || '0', 10);
  if (gagal >= 5) throw new Error('Terlalu banyak percobaan. Coba lagi 15 menit lagi.');

  var bp = akunBP_(email), sumber = null, alasan = '';
  // 1) Email & password akun Bina Prestasi (hanya dibaca & dicocokkan; tidak ada yang ditulis ke Bina Prestasi)
  if (bp && bp['Hash Password'] && bp['Salt']) {
    var kunci = bp['Terkunci Sampai'] ? new Date(String(bp['Terkunci Sampai']).replace(' ', 'T')) : null;
    if (!ya_(bp['Aktif'])) alasan = 'Akun Bina Prestasi Anda nonaktif. Hubungi admin.';
    else if (kunci && !isNaN(kunci.getTime()) && kunci > new Date()) alasan = 'Akun sedang terkunci di Bina Prestasi. Coba lagi nanti.';
    else if (hashBP_(pw, bp['Salt']) === bp['Hash Password'] || hashBP_(pw.trim(), bp['Salt']) === bp['Hash Password']) sumber = 'bp';
  }
  // 2) Akun cadangan admin (PIN dari setup())
  if (!sumber && email === CONFIG.ADMIN_CADANGAN.toLowerCase()) {
    var hc = PropertiesService.getScriptProperties().getProperty('PIN_CADANGAN_HASH');
    if (hc && hashAkses_(email, pw.trim()) === hc) sumber = 'cadangan';
  }
  if (!sumber) {
    cache.put(kGagal, String(gagal + 1), 900);
    throw new Error(alasan || (bp ? 'Password salah. Gunakan password yang sama dengan Bina Prestasi.' : 'Email tidak terdaftar atau password salah.'));
  }
  cache.remove(kGagal);

  var peran = (email === CONFIG.ADMIN_CADANGAN.toLowerCase() || (bp && /admin/i.test(bp['Peran']))) ? 'admin' : 'guru';
  var user = { id: email, peran: peran, email: email, nama: (bp && bp['Nama']) || email, sumber: sumber };
  var onboarding = catatLogin_(user, email);
  return { token: buatSesi_(user), user: user, onboarding: onboarding };
}

function aksiLoginSiswa_(d) {
  var nis = String(d.nis || '').trim();
  var pin = String(d.pin || '').trim();
  if (!nis || !pin) throw new Error('Isi NIS dan PIN.');
  var cache = CacheService.getScriptCache();
  var kGagal = 'gagal_s_' + nis;
  var gagal = parseInt(cache.get(kGagal) || '0', 10);
  if (gagal >= 5) throw new Error('Terlalu banyak percobaan. Coba lagi 15 menit lagi.');
  var s = master_('03_Master_Siswa').rows.filter(function (r) { return r.nis === nis && ya_(r.status_aktif); })[0];
  if (!s || !s.pin_akses_hash || s.pin_akses_hash !== hashAkses_(nis, pin)) {
    cache.put(kGagal, String(gagal + 1), 900);
    throw new Error('NIS atau PIN salah.');
  }
  cache.remove(kGagal);
  var user = { id: 'S:' + s.student_id, peran: 'siswa', nama: s.nama_lengkap, student_id: s.student_id, class_id: s.class_id, nis: nis };
  var onboarding = catatLogin_(user, nis);
  return { token: buatSesi_(user), user: user, onboarding: onboarding };
}

function aksiLogout_(user, d, token) {
  if (token) CacheService.getScriptCache().remove('tok_' + token);
  return true;
}

function aksiOnboardingSelesai_(user) {
  return kunci_(function () {
    var t = tabel_('08_User_Onboarding');
    var r = t.rows.filter(function (x) { return x.user_id === user.id; })[0];
    if (r) { r.has_completed_onboarding = 'TRUE'; ubah_(t, r._row, r); }
    else tambah_(t, { user_id: user.id, role: user.peran, identifier: user.email || user.nis || '', nama: user.nama,
      has_completed_onboarding: 'TRUE', last_login_at: sekarang_() });
    return true;
  });
}

function aksiGantiPin_(user, d) {
  var baru = String(d.pinBaru || '');
  if (!/^\d{6}$/.test(baru)) throw new Error('PIN baru harus 6 digit angka.');
  return kunci_(function () {
    var t = tabel_('03_Master_Siswa');
    var s = t.rows.filter(function (r) { return r.student_id === user.student_id && ya_(r.status_aktif); })[0];
    if (!s || s.pin_akses_hash !== hashAkses_(s.nis, String(d.pinLama || '').trim())) throw new Error('PIN lama salah.');
    s.pin_akses_hash = hashAkses_(s.nis, baru);
    s.pin_awal = '';
    ubah_(t, s._row, s);
    bersihCache_('03_Master_Siswa');
    return true;
  });
}

/* =================================================================== *
 *  KONFIGURASI & AKSES
 * =================================================================== */

function cfgObj_(r) {
  var k = angka_(r.kktp);
  var o = {
    config_id: r.config_id, nama_sekolah: r.nama_sekolah, tahun_pelajaran: r.tahun_pelajaran, semester: r.semester,
    mata_pelajaran: r.mata_pelajaran, nama_guru: r.nama_guru, email_guru: String(r.email_guru || '').toLowerCase(),
    kktp: isNaN(k) ? 75 : k, bm_dihitung_nol: ya_(r.bm_dihitung_nol), tampilkan_nilai_siswa: ya_(r.tampilkan_nilai_siswa),
    kelas_diampu: daftar_(r.kelas_diampu), updated_at: r.updated_at, sheet_id: r.sheet_id || '', sheet_url: r.sheet_url || ''
  };
  KATEGORI.forEach(function (c) { var b = angka_(r['bobot_' + c]); o['bobot_' + c] = isNaN(b) ? 0 : b; });
  return o;
}

function cfgList_() {
  return master_('00_Konfigurasi').rows.filter(function (r) { return !ya_(r.is_deleted); }).map(cfgObj_);
}
function cfgBoleh_(user, cfg) { return user.peran === 'admin' || cfg.email_guru === String(user.email || '').toLowerCase(); }

/** Ambil konfigurasi milik user (admin: semua) atau galat. */
function cfgAkses_(user, id) {
  var c = cfgList_().filter(function (x) { return x.config_id === id; })[0];
  if (!c) throw new Error('Konfigurasi mapel tidak ditemukan.');
  if (!cfgBoleh_(user, c)) throw new Error('Anda tidak punya akses ke konfigurasi mapel ini.');
  return c;
}
function kelasAkses_(cfg, classId) {
  if (KELAS.indexOf(classId) < 0 || cfg.kelas_diampu.indexOf(classId) < 0)
    throw new Error('Kelas ' + classId + ' tidak termasuk kelas yang diampu pada konfigurasi ini.');
}
/** Kelas boleh diakses user (admin: semua; guru: gabungan kelas_diampu semua konfigurasinya). */
function kelasBolehUser_(user, classId) {
  if (KELAS.indexOf(classId) < 0) return false;
  if (user.peran === 'admin') return true;
  return cfgList_().some(function (c) { return cfgBoleh_(user, c) && c.kelas_diampu.indexOf(classId) >= 0; });
}
function wajibKelasUser_(user, classId) {
  if (!kelasBolehUser_(user, classId)) throw new Error('Anda tidak punya akses ke kelas ' + classId + '.');
}

function aksiKonfigurasiSimpan_(user, d) {
  var mapel = String(d.mata_pelajaran || '').trim();
  if (!mapel) throw new Error('Isi mata pelajaran.');
  var kelas = KELAS.filter(function (k) { return (d.kelas_diampu || []).indexOf(k) >= 0; });
  if (!kelas.length) throw new Error('Pilih minimal satu kelas yang diampu.');
  var kktp = angka_(d.kktp);
  if (isNaN(kktp) || kktp < 0 || kktp > 100) throw new Error('KKTP harus berupa angka 0–100.');
  var bobot = {}, total = 0;
  KATEGORI.forEach(function (c) {
    var b = angka_(d['bobot_' + c]);
    if (isNaN(b) || b < 0 || b > 100) throw new Error('Bobot ' + LABEL_KATEGORI[c] + ' harus berupa angka 0–100.');
    bobot[c] = b; total += b;
  });
  if (Math.abs(total - 100) > 0.0001) throw new Error('Total bobot harus tepat 100% (saat ini ' + bulat2_(total) + '%).');

  return kunci_(function () {
    var t = tabel_('00_Konfigurasi');
    var now = sekarang_();
    var email = String(user.email || '').toLowerCase();
    var r = null;
    if (d.config_id) {
      r = t.rows.filter(function (x) { return x.config_id === d.config_id && !ya_(x.is_deleted); })[0];
      if (!r) throw new Error('Konfigurasi mapel tidak ditemukan.');
      if (!cfgBoleh_(user, cfgObj_(r))) throw new Error('Anda hanya boleh mengubah konfigurasi milik Anda.');
    } else {
      var kembar = t.rows.some(function (x) {
        return !ya_(x.is_deleted) && String(x.email_guru).toLowerCase() === email && normal_(x.mata_pelajaran) === normal_(mapel);
      });
      if (kembar) throw new Error('Anda sudah punya konfigurasi untuk mapel "' + mapel + '". Ubah konfigurasi yang ada.');
      r = { config_id: 'CFG-' + idPendek_().slice(0, 8), nama_sekolah: CONFIG.SCHOOL, tahun_pelajaran: CONFIG.TAHUN_PELAJARAN,
        semester: CONFIG.SEMESTER, nama_guru: user.nama, email_guru: email, is_deleted: 'FALSE' };
    }
    r.mata_pelajaran = mapel;
    r.kktp = kktp;
    r.bm_dihitung_nol = boolTeks_(d.bm_dihitung_nol === undefined && d.config_id ? ya_(r.bm_dihitung_nol) : ya_(d.bm_dihitung_nol));
    r.tampilkan_nilai_siswa = boolTeks_(d.tampilkan_nilai_siswa === undefined && d.config_id ? ya_(r.tampilkan_nilai_siswa) : ya_(d.tampilkan_nilai_siswa));
    KATEGORI.forEach(function (c) { r['bobot_' + c] = bobot[c]; });
    r.kelas_diampu = kelas.join(',');
    r.updated_at = now;
    if (r._row) ubah_(t, r._row, r); else tambah_(t, r);
    bersihCache_('00_Konfigurasi');
    var cfg = cfgObj_(r);
    segarkanRekap_([cfg], {});
    return cfg;
  });
}

function aksiKonfigurasiHapus_(user, d) {
  return kunci_(function () {
    var t = tabel_('00_Konfigurasi');
    var r = t.rows.filter(function (x) { return x.config_id === d.config_id && !ya_(x.is_deleted); })[0];
    if (!r) throw new Error('Konfigurasi mapel tidak ditemukan.');
    if (!cfgBoleh_(user, cfgObj_(r))) throw new Error('Anda hanya boleh menghapus konfigurasi milik Anda.');
    r.is_deleted = 'TRUE'; r.updated_at = sekarang_();
    ubah_(t, r._row, r);
    bersihCache_('00_Konfigurasi');
    return true;
  });
}

/* =================================================================== *
 *  DATA SISWA, KELAS & SINKRONISASI DARI BINA PRESTASI
 * =================================================================== */

function siswaObj_(r) {
  return { student_id: r.student_id, nis: r.nis, nama: r.nama_lengkap, class_id: r.class_id,
    no_urut: parseInt(r.no_urut, 10) || 0, catatan_guru: r.catatan_guru, catatan_publik: ya_(r.catatan_publik) };
}

/** Siswa aktif per kelas (dari cache master), terurut no_urut. */
function siswaAktifPerKelas_() {
  var peta = {};
  master_('03_Master_Siswa').rows.forEach(function (r) {
    if (!ya_(r.status_aktif)) return;
    (peta[r.class_id] = peta[r.class_id] || []).push(r);
  });
  Object.keys(peta).forEach(function (k) {
    peta[k].sort(function (a, b) { return (parseInt(a.no_urut, 10) || 0) - (parseInt(b.no_urut, 10) || 0); });
  });
  return peta;
}

/** Tulis ulang seluruh badan tab (satu setValues). Baris dengan _row diubah di tempat; tanpa _row ditambahkan. */
function tulisSemua_(t, objs) {
  var out = t.v.slice(1);
  objs.forEach(function (o) {
    if (o._row) out[o._row - 2] = barisDari_(t, o);
  });
  objs.forEach(function (o) { if (!o._row) out.push(barisDari_(t, o)); });
  if (out.length) t.sh.getRange(2, 1, out.length, t.h.length).setValues(out);
}

/** Sinkron master siswa dari sheet Siswa Bina Prestasi. PIN siswa yang sudah ada tidak pernah diubah. */
function sinkronSiswaInti_() {
  var bpRows = tabel_('Siswa', bp_()).rows;
  var daftarBP = {};
  bpRows.forEach(function (r) {
    var st = String(r['Status'] || '').trim().toLowerCase();
    if (st && st !== 'aktif') return;                    // Dihapus / non-aktif / lulus dsb diabaikan
    var kelas = kelasKode_(r['Kelas']);
    var id = String(r['ID'] || '').trim();
    var nama = String(r['Nama'] || '').trim();
    if (!kelas || !id || !nama) return;
    daftarBP[id] = { id: id, nis: String(r['NIS'] || '').trim(), nama: nama, kelas: kelas };
  });

  return kunci_(function () {
    var t = tabel_('03_Master_Siswa');
    var now = sekarang_();
    var idx = {};
    t.rows.forEach(function (r) { idx[r.student_id] = r; });
    var h = { tambah: 0, ubah: 0, nonaktif: 0, pinDireset: 0 };
    var semua = t.rows.slice();

    Object.keys(daftarBP).forEach(function (id) {
      var s = daftarBP[id], r = idx[id];
      if (!r) {
        var pin = pinAcak_();
        var baru = { student_id: id, nis: s.nis, nama_lengkap: s.nama, class_id: s.kelas, no_urut: '', pin_akses_hash: hashAkses_(s.nis, pin),
          catatan_guru: '', catatan_publik: 'FALSE', status_aktif: 'TRUE', pin_awal: pin };
        semua.push(baru); idx[id] = baru; h.tambah++;
        return;
      }
      var berubah = false;
      if (r.nama_lengkap !== s.nama) { r.nama_lengkap = s.nama; berubah = true; }
      if (r.class_id !== s.kelas) { r.class_id = s.kelas; berubah = true; }
      if (r.nis !== s.nis) {
        r.nis = s.nis; berubah = true;
        // hash memuat NIS: bangun ulang dari PIN awal bila masih ada; bila siswa sudah mengganti PIN, buat PIN baru
        if (r.pin_awal) r.pin_akses_hash = hashAkses_(s.nis, r.pin_awal);
        else { var p2 = pinAcak_(); r.pin_akses_hash = hashAkses_(s.nis, p2); r.pin_awal = p2; h.pinDireset++; }
      }
      if (!ya_(r.status_aktif)) { r.status_aktif = 'TRUE'; berubah = true; }
      if (berubah) h.ubah++;
    });
    semua.forEach(function (r) {
      if (!daftarBP[r.student_id] && ya_(r.status_aktif)) { r.status_aktif = 'FALSE'; h.nonaktif++; }
    });

    // no_urut: urut abjad nama per kelas (hanya siswa aktif)
    var perKelas = {};
    semua.forEach(function (r) {
      if (!ya_(r.status_aktif)) return;
      (perKelas[r.class_id] = perKelas[r.class_id] || []).push(r);
    });
    var jumlah = {};
    Object.keys(perKelas).forEach(function (k) {
      perKelas[k].sort(function (a, b) { return normal_(a.nama_lengkap) < normal_(b.nama_lengkap) ? -1 : normal_(a.nama_lengkap) > normal_(b.nama_lengkap) ? 1 : 0; });
      perKelas[k].forEach(function (r, i) { r.no_urut = i + 1; });
      jumlah[k] = perKelas[k].length;
    });
    semua.forEach(function (r) { if (!ya_(r.status_aktif)) r.no_urut = ''; });
    tulisSemua_(t, semua);

    // jumlah_siswa_aktif di 01_Master_Kelas
    var tk = tabel_('01_Master_Kelas');
    tk.rows.forEach(function (r) { r.jumlah_siswa_aktif = jumlah[r.class_id] || 0; });
    tulisSemua_(tk, tk.rows);
    bersihCache_();

    h.aktif = Object.keys(jumlah).reduce(function (a, k) { return a + jumlah[k]; }, 0);
    if (h.tambah || h.ubah || h.nonaktif) {
      try { segarkanRekap_(cfgList_(), {}); } catch (e) { }
    }
    return h;
  });
}

function aksiSinkronSiswa_() { return sinkronSiswaInti_(); }

function aksiCatatanSiswaSimpan_(user, d) {
  return kunci_(function () {
    var t = tabel_('03_Master_Siswa');
    var s = t.rows.filter(function (r) { return r.student_id === d.student_id && ya_(r.status_aktif); })[0];
    if (!s) throw new Error('Siswa tidak ditemukan.');
    wajibKelasUser_(user, s.class_id);
    s.catatan_guru = String(d.catatan_guru || '').slice(0, 1000);
    s.catatan_publik = boolTeks_(ya_(d.catatan_publik));
    ubah_(t, s._row, s);
    bersihCache_('03_Master_Siswa');
    return { student_id: s.student_id, catatan_guru: s.catatan_guru, catatan_publik: ya_(s.catatan_publik) };
  });
}

function aksiPinSiswa_(user, d) {
  wajibKelasUser_(user, d.class_id);
  return (siswaAktifPerKelas_()[d.class_id] || []).map(function (r) {
    return { nis: r.nis, nama: r.nama_lengkap, no_urut: parseInt(r.no_urut, 10) || 0, pin_awal: r.pin_awal || '(sudah diganti)' };
  });
}

function aksiResetPinSiswa_(user, d) {
  return kunci_(function () {
    var t = tabel_('03_Master_Siswa');
    var s = t.rows.filter(function (r) { return r.student_id === d.student_id && ya_(r.status_aktif); })[0];
    if (!s) throw new Error('Siswa tidak ditemukan.');
    wajibKelasUser_(user, s.class_id);
    var pin = pinAcak_();
    s.pin_akses_hash = hashAkses_(s.nis, pin);
    s.pin_awal = pin;
    ubah_(t, s._row, s);
    bersihCache_('03_Master_Siswa');
    return { pin: pin, nis: s.nis, nama: s.nama_lengkap };
  });
}

/* =================================================================== *
 *  TUGAS & NILAI (objek, mesin kalkulasi)
 * =================================================================== */

function tugasObj_(r) {
  return {
    assignment_id: r.assignment_id, config_id: r.config_id, class_id: r.class_id, mata_pelajaran: r.mata_pelajaran,
    judul_tugas: r.judul_tugas, kategori: r.kategori, bab_label: r.bab_label || TANPA_BAB, lacak_pengumpulan: ya_(r.lacak_pengumpulan),
    tenggat_waktu: tanggalIso_(r.tenggat_waktu), deskripsi_singkat: r.deskripsi_singkat, urutan: parseInt(r.urutan, 10) || 0,
    is_deleted: ya_(r.is_deleted), created_by: r.created_by, created_at: r.created_at
  };
}

function nilaiObj_(r) {
  var n = angka_(r.nilai);
  return { grade_id: r.grade_id, assignment_id: r.assignment_id, class_id: r.class_id, student_id: r.student_id,
    nilai: isNaN(n) ? null : n, status: String(r.status_pengumpulan || '').toUpperCase(), catatan_tugas: r.catatan_tugas, updated_at: r.updated_at };
}

function babNorm_(b) {
  b = String(b == null ? '' : b).trim().replace(/\s+/g, ' ');
  return (!b || b.toLowerCase() === 'tanpa bab') ? TANPA_BAB : b;
}

function rataRata_(a) {
  var s = 0;
  for (var i = 0; i < a.length; i++) s += a[i];
  return s / a.length;
}

/** Nilai efektif satu sel: angka bila diisi; 0 bila kosong, status B, dan BM dihitung 0; selain itu diabaikan (null). */
function nilaiEfektif_(n, cfg) {
  if (!n) return null;
  if (n.nilai !== null && n.nilai !== undefined) return n.nilai;
  if (n.status === 'B' && cfg.bm_dihitung_nol) return 0;
  return null;
}

/**
 * Mesin kalkulasi PRD 5.3 untuk SATU siswa.
 *  tugasAktif : tugas (tidak dihapus) untuk config+kelas
 *  peta       : assignment_id -> {nilai, status}
 * Mengembalikan {rata:{kategori:rata|null}, na:int|null}.
 */
function hitungSiswa_(cfg, tugasAktif, peta) {
  var kat = {};
  KATEGORI.forEach(function (k) { kat[k] = { bab: {}, mandiri: [] }; });
  tugasAktif.forEach(function (t) {
    var k = kat[t.kategori];
    if (!k) return;
    var v = nilaiEfektif_(peta[t.assignment_id], cfg);
    if (v === null) return;
    var bab = babNorm_(t.bab_label);
    if (bab === TANPA_BAB) k.mandiri.push(v);
    else (k.bab[bab] = k.bab[bab] || []).push(v);
  });
  var rata = {}, sBobot = 0, sNilai = 0;
  KATEGORI.forEach(function (c) {
    var komponen = Object.keys(kat[c].bab).map(function (b) { return rataRata_(kat[c].bab[b]); }).concat(kat[c].mandiri);
    rata[c] = komponen.length ? rataRata_(komponen) : null;
    if (rata[c] !== null) { sNilai += rata[c] * cfg['bobot_' + c]; sBobot += cfg['bobot_' + c]; }
  });
  return { rata: rata, na: sBobot > 0 ? Math.round(sNilai / sBobot + 1e-9) : null };
}

/**
 * Hitung satu kelas.
 *  tugas/nilaiRows : objek hasil tugasObj_/nilaiObj_ (boleh mencakup kelas lain; difilter di sini)
 *  siswa           : baris master siswa aktif kelas itu
 */
function hitungKelas_(cfg, classId, tugas, nilaiRows, siswa) {
  var tugasAktif = tugas.filter(function (t) { return t.config_id === cfg.config_id && t.class_id === classId && !t.is_deleted; })
    .sort(function (a, b) { return a.urutan - b.urutan; });
  var idT = {};
  tugasAktif.forEach(function (t) { idT[t.assignment_id] = true; });
  var peta = {};
  nilaiRows.forEach(function (n) {
    if (!idT[n.assignment_id]) return;
    (peta[n.student_id] = peta[n.student_id] || {})[n.assignment_id] = n;
  });
  var perSiswa = {}, jumlahNA = 0, sumNA = 0, tuntas = 0, belumTuntas = 0, nB = 0, nL = 0;
  siswa.forEach(function (s) {
    var pm = peta[s.student_id] || {};
    var h = hitungSiswa_(cfg, tugasAktif, pm);
    h.tunggakan = 0; h.terlambat = 0;
    tugasAktif.forEach(function (t) {
      var n = pm[t.assignment_id];
      if (!n) return;
      if (n.status === 'B') { h.tunggakan++; nB++; } else if (n.status === 'L') { h.terlambat++; nL++; }
    });
    h.tuntas = h.na === null ? null : h.na >= cfg.kktp;
    if (h.na !== null) { jumlahNA++; sumNA += h.na; if (h.tuntas) tuntas++; else belumTuntas++; }
    perSiswa[s.student_id] = h;
  });
  var rekap = {
    config_id: cfg.config_id, class_id: classId, jumlah_siswa: siswa.length,
    rata_rata_akhir: jumlahNA ? bulat1_(sumNA / jumlahNA) : null,
    tuntas: tuntas, belum_tuntas: belumTuntas, belum_ada_nilai: siswa.length - jumlahNA,
    persen_tuntas: jumlahNA ? Math.round(tuntas / jumlahNA * 100) : 0,
    total_belum_mengumpulkan: nB, total_terlambat: nL, last_synced: sekarang_()
  };
  return { perSiswa: perSiswa, rekap: rekap, tugas: tugasAktif };
}

function rekapObj_(r) {
  var n = function (x) { var v = angka_(x); return isNaN(v) ? 0 : v; };
  var rata = angka_(r.rata_rata_akhir);
  return { config_id: r.config_id, class_id: r.class_id, jumlah_siswa: n(r.jumlah_siswa), rata_rata_akhir: isNaN(rata) ? null : rata,
    tuntas: n(r.tuntas), belum_tuntas: n(r.belum_tuntas), belum_ada_nilai: n(r.belum_ada_nilai), persen_tuntas: n(r.persen_tuntas),
    total_belum_mengumpulkan: n(r.total_belum_mengumpulkan), total_terlambat: n(r.total_terlambat), last_synced: r.last_synced };
}

/** Upsert baris 07_Rekap_Cache untuk daftar rekap (satu kali baca, satu/dua kali tulis). Panggil di dalam kunci_. */
function tulisRekap_(daftarRekap) {
  if (!daftarRekap.length) return;
  var t = tabel_('07_Rekap_Cache');
  var idx = {};
  t.rows.forEach(function (r) { idx[r.config_id + '|' + r.class_id] = r; });
  var ubahan = [], baru = [];
  daftarRekap.forEach(function (rk) {
    var o = {};
    Object.keys(rk).forEach(function (k) { o[k] = rk[k] === null ? '' : rk[k]; });
    var r = idx[rk.config_id + '|' + rk.class_id];
    if (r) { Object.keys(o).forEach(function (k) { r[k] = o[k]; }); ubahan.push(r); }
    else { baru.push(o); idx[rk.config_id + '|' + rk.class_id] = o; }
  });
  tulisBaris_(t, ubahan, baru);
}

/**
 * Hitung ulang & simpan rekap untuk daftar konfigurasi. opsi.kelas = batasi kelas;
 * opsi.t04/opsi.t05 = tabel yang sudah dibaca (agar tidak membaca ulang). Panggil di dalam kunci_.
 */
function segarkanRekap_(cfgList, opsi) {
  opsi = opsi || {};
  var t04 = opsi.t04 || tabel_('04_Master_Tugas');
  var t05 = opsi.t05 || tabel_('05_Nilai_Pengumpulan');
  var tugas = t04.rows.map(tugasObj_), nilai = t05.rows.map(nilaiObj_);
  var perKelas = siswaAktifPerKelas_();
  var hasil = [];
  cfgList.forEach(function (cfg) {
    (opsi.kelas || cfg.kelas_diampu).forEach(function (cid) {
      hasil.push(hitungKelas_(cfg, cid, tugas, nilai, perKelas[cid] || []).rekap);
    });
  });
  tulisRekap_(hasil);
  return hasil;
}

/* ---------- konfigurasi -> ringkasan untuk frontend guru ---------- */

function kelasInfo_(r, jumlah) {
  return { class_id: r.class_id, nama_kelas: r.nama_kelas, jenjang: r.jenjang, wali_kelas_1: r.wali_kelas_1, wa_wali_1: r.wa_wali_1,
    wali_kelas_2: r.wali_kelas_2, wa_wali_2: r.wa_wali_2, jumlah_siswa: jumlah, status_aktif: ya_(r.status_aktif) };
}

function aksiBootstrap_(user) {
  var cfgs = cfgList_();
  var milik = cfgs.filter(function (c) { return cfgBoleh_(user, c); });
  var perKelas = siswaAktifPerKelas_();
  var kelas = master_('01_Master_Kelas').rows.map(function (r) { return kelasInfo_(r, (perKelas[r.class_id] || []).length); });
  var idCfg = {};
  milik.forEach(function (c) { idCfg[c.config_id] = true; });
  var rekap = tabel_('07_Rekap_Cache').rows.filter(function (r) { return idCfg[r.config_id]; }).map(rekapObj_);
  var ob = tabel_('08_User_Onboarding').rows.filter(function (r) { return r.user_id === user.id; })[0];
  return {
    user: user, kelas: kelas,
    konfigurasi: milik.map(function (c) {
      var o = {}; Object.keys(c).forEach(function (k) { o[k] = c[k]; });
      o.milik = c.email_guru === String(user.email || '').toLowerCase();
      return o;
    }),
    mapelSaran: MAPEL_SARAN, rekap: rekap, onboarding: !!(ob && ya_(ob.has_completed_onboarding))
  };
}

/* =================================================================== *
 *  DASHBOARD & KELAS
 * =================================================================== */

function agregat_(daftar) {
  var a = { jumlah_siswa: 0, tuntas: 0, belum_tuntas: 0, belum_ada_nilai: 0, total_belum_mengumpulkan: 0, total_terlambat: 0 };
  var sumTimbang = 0, nNA = 0;
  daftar.forEach(function (r) {
    a.jumlah_siswa += r.jumlah_siswa; a.tuntas += r.tuntas; a.belum_tuntas += r.belum_tuntas; a.belum_ada_nilai += r.belum_ada_nilai;
    a.total_belum_mengumpulkan += r.total_belum_mengumpulkan; a.total_terlambat += r.total_terlambat;
    var n = r.tuntas + r.belum_tuntas;
    if (r.rata_rata_akhir !== null) { sumTimbang += r.rata_rata_akhir * n; nNA += n; }
  });
  a.rata_rata_akhir = nNA ? bulat1_(sumTimbang / nNA) : null;
  a.persen_tuntas = nNA ? Math.round(a.tuntas / nNA * 100) : 0;
  return a;
}

function jurnalObj_(r) {
  var ab = jsonAman_(r.absensi_json, {});
  return { journal_id: r.journal_id, config_id: r.config_id, class_id: r.class_id, mata_pelajaran: r.mata_pelajaran,
    tanggal: tanggalIso_(r.tanggal), jam_ke: r.jam_ke, pertemuan_ke: parseInt(r.pertemuan_ke, 10) || 0, bab_materi: r.bab_materi,
    ringkasan_kegiatan: r.ringkasan_kegiatan, linked_assignment_id: r.linked_assignment_id, siswa_tidak_hadir: r.siswa_tidak_hadir,
    catatan_kendala: r.catatan_kendala, rencana_pertemuan_berikut: r.rencana_pertemuan_berikut,
    absensi: { S: ab.S || [], I: ab.I || [], A: ab.A || [] }, created_by: r.created_by, updated_at: r.updated_at };
}
function urutJurnalDesc_(a, b) {
  if (a.tanggal !== b.tanggal) return a.tanggal < b.tanggal ? 1 : -1;
  return b.pertemuan_ke - a.pertemuan_ke;
}

function aksiDashboard_(user, d) {
  var cfg = cfgAkses_(user, d.config_id);
  var peta = {};
  tabel_('07_Rekap_Cache').rows.forEach(function (r) { if (r.config_id === cfg.config_id) peta[r.class_id] = rekapObj_(r); });
  var hilang = cfg.kelas_diampu.filter(function (k) { return !peta[k]; });
  if (hilang.length) {
    kunci_(function () { segarkanRekap_([cfg], { kelas: hilang }).forEach(function (r) { peta[r.class_id] = rekapObj_(r); }); });
  }
  var rekap = cfg.kelas_diampu.map(function (k) { return peta[k]; });
  var k7 = rekap.filter(function (r) { return r.class_id.charAt(0) === '7'; });
  var k8 = rekap.filter(function (r) { return r.class_id.charAt(0) === '8'; });
  var semua = agregat_(rekap);
  var jurnal = tabel_('06_Jurnal_Kelas').rows.filter(function (r) { return r.config_id === cfg.config_id && !ya_(r.is_deleted); })
    .map(jurnalObj_).sort(urutJurnalDesc_).slice(0, 5);
  return {
    kpi: {
      rata_akhir: semua.rata_rata_akhir, persen_tuntas: semua.persen_tuntas, belum_mengumpulkan: semua.total_belum_mengumpulkan,
      terlambat: semua.total_terlambat,
      trenPerKelas: rekap.map(function (r) { return { class_id: r.class_id, rata: r.rata_rata_akhir }; })
    },
    rekap: rekap,
    agregat: { kelas7: agregat_(k7), kelas8: agregat_(k8), semua: semua },
    jurnalTerakhir: jurnal
  };
}

function aksiKelas_(user, d) {
  var cfg = cfgAkses_(user, d.config_id);
  var cid = String(d.class_id || '');
  kelasAkses_(cfg, cid);
  var mk = master_('01_Master_Kelas').rows.filter(function (r) { return r.class_id === cid; })[0];
  if (!mk) throw new Error('Kelas tidak ditemukan.');
  var siswaRows = siswaAktifPerKelas_()[cid] || [];
  var tugasSemua = tabel_('04_Master_Tugas').rows.filter(function (r) { return r.config_id === cfg.config_id && r.class_id === cid; })
    .map(tugasObj_).sort(function (a, b) { return a.urutan - b.urutan; });
  var tugasAktif = tugasSemua.filter(function (t) { return !t.is_deleted; });
  var idT = {};
  tugasSemua.forEach(function (t) { idT[t.assignment_id] = true; });
  var nilaiAll = tabel_('05_Nilai_Pengumpulan').rows.filter(function (r) { return r.class_id === cid && idT[r.assignment_id]; }).map(nilaiObj_);
  var h = hitungKelas_(cfg, cid, tugasSemua, nilaiAll, siswaRows);
  var jurnal = tabel_('06_Jurnal_Kelas').rows.filter(function (r) { return r.config_id === cfg.config_id && r.class_id === cid && !ya_(r.is_deleted); })
    .map(jurnalObj_).sort(urutJurnalDesc_);
  var perangkat = master_('02_Perangkat_Kelas').rows.filter(function (r) { return r.class_id === cid; }).map(perangkatObj_);

  var siswa = siswaRows.map(function (r) {
    var o = siswaObj_(r);
    if (r.pin_awal) o.pin_awal = r.pin_awal;
    return o;
  });
  var prioritas = siswa.map(function (s) {
    var x = h.perSiswa[s.student_id];
    return { student_id: s.student_id, nama: s.nama, tunggakan: x.tunggakan, na: x.na, di_bawah_kktp: x.na !== null && x.na < cfg.kktp };
  }).filter(function (p) { return p.tunggakan > 0 || p.di_bawah_kktp; })
    .sort(function (a, b) { return (b.tunggakan - a.tunggakan) || ((a.na === null ? 101 : a.na) - (b.na === null ? 101 : b.na)); })
    .slice(0, 10).map(function (p) { return { student_id: p.student_id, nama: p.nama, tunggakan: p.tunggakan, na: p.na }; });
  var terakhir = jurnal[0];
  return {
    kelas: kelasInfo_(mk, siswa.length), cfg: cfg, siswa: siswa, tugas: tugasAktif,
    tugasDihapus: tugasSemua.filter(function (t) { return t.is_deleted; }),
    nilai: nilaiAll.filter(function (n) { return idT[n.assignment_id] && (n.nilai !== null || n.status || n.catatan_tugas); }).map(function (n) {
      return { assignment_id: n.assignment_id, student_id: n.student_id, nilai: n.nilai, status: n.status, catatan_tugas: n.catatan_tugas };
    }).filter(function (n) { return tugasAktif.some(function (t) { return t.assignment_id === n.assignment_id; }); }),
    perangkat: perangkat, jurnal: jurnal, rekap: h.rekap, prioritas: prioritas,
    pengingat: terakhir && terakhir.rencana_pertemuan_berikut ? { rencana_pertemuan_berikut: terakhir.rencana_pertemuan_berikut, tanggal: terakhir.tanggal } : null
  };
}

/* =================================================================== *
 *  TUGAS
 * =================================================================== */

function normKategori_(k) {
  k = String(k || '').trim().toLowerCase();
  if (KATEGORI.indexOf(k) < 0) throw new Error('Kategori tugas tidak valid.');
  return k;
}

/** Bangun objek baris 04 baru (urutan = terakhir + 1 pada config+kelas). Tanpa kunci; panggil di dalam kunci_. */
function tugasBaruObj_(user, cfg, classId, d, t04, urutMax) {
  var judul = String(d.judul_tugas || '').trim();
  if (!judul) throw new Error('Isi judul tugas.');
  var k = classId;
  urutMax[k] = (urutMax[k] === undefined ? maxUrutan_(t04, cfg.config_id, classId) : urutMax[k]) + 1;
  return {
    assignment_id: 'TGS-' + idPendek_(), class_id: classId, mata_pelajaran: cfg.mata_pelajaran, judul_tugas: judul.slice(0, 200),
    kategori: normKategori_(d.kategori || 'formatif'), bab_label: babNorm_(d.bab_label),
    lacak_pengumpulan: boolTeks_(d.lacak_pengumpulan === undefined ? true : ya_(d.lacak_pengumpulan)),
    tenggat_waktu: tanggalIso_(d.tenggat_waktu), deskripsi_singkat: String(d.deskripsi_singkat || '').slice(0, 500),
    urutan: urutMax[k], is_deleted: 'FALSE', config_id: cfg.config_id, created_by: user.email, created_at: sekarang_()
  };
}
function maxUrutan_(t04, configId, classId) {
  var m = 0;
  t04.rows.forEach(function (r) {
    if (r.config_id === configId && r.class_id === classId) m = Math.max(m, parseInt(r.urutan, 10) || 0);
  });
  return m;
}

function aksiTugasSimpan_(user, d) {
  var cfg = cfgAkses_(user, d.config_id);
  return kunci_(function () {
    var t04 = tabel_('04_Master_Tugas');
    if (d.assignment_id) {
      var r = t04.rows.filter(function (x) { return x.assignment_id === d.assignment_id && x.config_id === cfg.config_id; })[0];
      if (!r) throw new Error('Tugas tidak ditemukan.');
      kelasAkses_(cfg, r.class_id);
      var judul = String(d.judul_tugas || '').trim();
      if (!judul) throw new Error('Isi judul tugas.');
      r.judul_tugas = judul.slice(0, 200);
      r.kategori = normKategori_(d.kategori || r.kategori);
      r.bab_label = babNorm_(d.bab_label);
      if (d.lacak_pengumpulan !== undefined) r.lacak_pengumpulan = boolTeks_(ya_(d.lacak_pengumpulan));
      if (d.tenggat_waktu !== undefined) r.tenggat_waktu = tanggalIso_(d.tenggat_waktu);
      if (d.deskripsi_singkat !== undefined) r.deskripsi_singkat = String(d.deskripsi_singkat || '').slice(0, 500);
      ubah_(t04, r._row, r);
      segarkanRekap_([cfg], { kelas: [r.class_id], t04: t04 });
      return tugasObj_(r);
    }
    var daftarKelas = KELAS.filter(function (k) { return (d.kelas || []).indexOf(k) >= 0; });
    if (!daftarKelas.length) throw new Error('Pilih minimal satu kelas untuk tugas ini.');
    daftarKelas.forEach(function (k) { kelasAkses_(cfg, k); });
    var urutMax = {}, baru = daftarKelas.map(function (k) { return tugasBaruObj_(user, cfg, k, d, t04, urutMax); });
    tambahBanyak_(t04, baru);
    segarkanRekap_([cfg], { kelas: daftarKelas, t04: t04 });
    var hasil = baru.map(tugasObj_);
    var utama = Object.assign({}, hasil[0]);
    utama.salinan = hasil;           // semua salinan per kelas; objek utama = salinan kelas pertama
    return utama;
  });
}

function ubahHapusTugas_(user, id, hapus) {
  return kunci_(function () {
    var t04 = tabel_('04_Master_Tugas');
    var r = t04.rows.filter(function (x) { return x.assignment_id === id; })[0];
    if (!r) throw new Error('Tugas tidak ditemukan.');
    var cfg = cfgAkses_(user, r.config_id);
    kelasAkses_(cfg, r.class_id);
    r.is_deleted = boolTeks_(hapus);
    ubah_(t04, r._row, r);
    segarkanRekap_([cfg], { kelas: [r.class_id], t04: t04 });
    return tugasObj_(r);
  });
}
function aksiTugasHapus_(user, d) { return ubahHapusTugas_(user, d.assignment_id, true); }
function aksiTugasPulihkan_(user, d) { return ubahHapusTugas_(user, d.assignment_id, false); }

/* =================================================================== *
 *  NILAI (batch)
 * =================================================================== */

function aksiNilaiBatch_(user, d) {
  var cfg = cfgAkses_(user, d.config_id);
  var cid = String(d.class_id || '');
  kelasAkses_(cfg, cid);
  var items = d.items;
  if (!Array.isArray(items)) throw new Error('Data nilai tidak valid.');
  var sid = {};
  (siswaAktifPerKelas_()[cid] || []).forEach(function (s) { sid[s.student_id] = true; });

  return kunci_(function () { return terapkanNilai_(user, cfg, cid, items, sid); });
}

/** Inti penyimpanan nilai. WAJIB dipanggil saat kunci_ sudah dipegang. opsi.t04/t05 boleh dibagi antarpanggilan. */
function terapkanNilai_(user, cfg, cid, items, sid, opsi) {
  opsi = opsi || {};
  {
    var t04 = opsi.t04 || tabel_('04_Master_Tugas');
    var t05 = opsi.t05 || tabel_('05_Nilai_Pengumpulan');
    var tugasKelas = {};
    t04.rows.forEach(function (r) {
      if (r.config_id === cfg.config_id && r.class_id === cid && !ya_(r.is_deleted)) tugasKelas[r.assignment_id] = tugasObj_(r);
    });
    var idx = {};
    t05.rows.forEach(function (r) { idx[r.assignment_id + '|' + r.student_id] = r; });

    var now = sekarang_();
    var ubahan = {}, ubahanList = [], baru = [];
    items.forEach(function (it, i) {
      var baris = ' (baris ' + (i + 1) + ')';
      var tg = tugasKelas[it.assignment_id];
      if (!tg) throw new Error('Tugas tidak ditemukan atau sudah dihapus' + baris + '.');
      if (!sid[it.student_id]) throw new Error('Siswa tidak ada di kelas ' + cid + baris + '.');
      var st = (it.status === undefined || it.status === null) ? null : String(it.status).trim().toUpperCase();
      var nl = it.nilai;
      if (typeof nl === 'string' && /^[TLBtlb]$/.test(nl.trim())) { st = nl.trim().toUpperCase(); nl = undefined; }   // huruf pintas di kolom nilai
      if (st !== null && STATUS_VALID.indexOf(st) < 0) throw new Error('Status harus T, L, B, atau kosong' + baris + '.');
      var adaNilai = nl !== undefined;
      var nilaiBaru = '';
      if (adaNilai && !(nl === null || String(nl).trim() === '')) {
        var n = angka_(nl);
        if (isNaN(n) || n < 0 || n > 100) throw new Error('Nilai harus angka 0–100' + baris + '.');
        nilaiBaru = bulat2_(n);
      }
      var key = it.assignment_id + '|' + it.student_id;
      var r = idx[key];
      var statusLama = r ? String(r.status_pengumpulan || '').toUpperCase() : '';
      var nilaiLama = r ? r.nilai : '';
      var status = st !== null ? st : statusLama;
      if (adaNilai && nilaiBaru === '' && st === null && statusLama === 'T') status = '';      // nilai dihapus: T otomatis ikut dihapus
      if (adaNilai && nilaiBaru !== '' && status === '' && tg.lacak_pengumpulan) status = 'T';  // nilai diisi & status kosong → Tepat Waktu
      var baruBaris = !r;
      if (baruBaris) {
        r = { grade_id: 'GRD-' + idPendek_(), assignment_id: it.assignment_id, class_id: cid, student_id: it.student_id, nilai: '',
          status_pengumpulan: '', catatan_tugas: '', updated_by: '', updated_at: '' };
        idx[key] = r; baru.push(r);
      }
      r.nilai = adaNilai ? nilaiBaru : nilaiLama;
      r.status_pengumpulan = status;
      if (it.catatan_tugas !== undefined) r.catatan_tugas = String(it.catatan_tugas || '').slice(0, 500);
      r.updated_by = user.email; r.updated_at = now;
      if (r._row && !ubahan[key]) { ubahan[key] = true; ubahanList.push(r); }
    });

    tulisBaris_(t05, ubahanList, baru);
    var rekap = segarkanRekap_([cfg], { kelas: [cid], t04: t04, t05: t05 })[0];
    if (typeof SG_TABEL_ !== 'undefined') SG_TABEL_ = { t04: t04, t05: t05 };
    return { rekap: rekapObj_(rekap), tersimpan: items.length, waktu: now };
  }
}

/* =================================================================== *
 *  JURNAL KELAS
 * =================================================================== */

function aksiJurnalSimpan_(user, d) {
  var cfg = cfgAkses_(user, d.config_id);
  var cid = String(d.class_id || '');
  kelasAkses_(cfg, cid);
  var tanggal = d.tanggal ? tanggalIso_(d.tanggal) : hariIni_();
  if (!tanggal) throw new Error('Tanggal tidak valid.');
  var siswa = siswaAktifPerKelas_()[cid] || [];
  var namaSiswa = {};
  siswa.forEach(function (s) { namaSiswa[s.student_id] = s; });
  var absensi = { S: [], I: [], A: [] };
  var ab = d.absensi || {};
  ['S', 'I', 'A'].forEach(function (k) {
    (ab[k] || []).forEach(function (id) {
      if (!namaSiswa[id]) throw new Error('Siswa pada absensi tidak ada di kelas ' + cid + '.');
      if (absensi[k].indexOf(id) < 0) absensi[k].push(id);
    });
  });
  var ringkas = [];
  ['S', 'I', 'A'].forEach(function (k) {
    absensi[k].slice().sort(function (a, b) { return (parseInt(namaSiswa[a].no_urut, 10) || 0) - (parseInt(namaSiswa[b].no_urut, 10) || 0); })
      .forEach(function (id) { ringkas.push(namaSiswa[id].nama_lengkap + ' (' + k + ')'); });
  });

  return kunci_(function () {
    var t06 = tabel_('06_Jurnal_Kelas');
    var r = null;
    if (d.journal_id) {
      r = t06.rows.filter(function (x) { return x.journal_id === d.journal_id && x.config_id === cfg.config_id && x.class_id === cid && !ya_(x.is_deleted); })[0];
      if (!r) throw new Error('Jurnal tidak ditemukan.');
    } else {
      var jumlah = t06.rows.filter(function (x) { return x.config_id === cfg.config_id && x.class_id === cid && !ya_(x.is_deleted); }).length;
      r = { journal_id: 'JRN-' + idPendek_(), class_id: cid, config_id: cfg.config_id, mata_pelajaran: cfg.mata_pelajaran,
        pertemuan_ke: jumlah + 1, linked_assignment_id: '', created_by: user.email, is_deleted: 'FALSE' };
    }
    var pk = parseInt(d.pertemuan_ke, 10);
    if (pk > 0) r.pertemuan_ke = pk;
    r.tanggal = tanggal;
    r.jam_ke = String(d.jam_ke == null ? '' : d.jam_ke).slice(0, 20);
    r.bab_materi = String(d.bab_materi || '').slice(0, 200);
    r.ringkasan_kegiatan = String(d.ringkasan_kegiatan || '').slice(0, 2000);
    r.catatan_kendala = String(d.catatan_kendala || '').slice(0, 1000);
    r.rencana_pertemuan_berikut = String(d.rencana_pertemuan_berikut || '').slice(0, 1000);
    r.siswa_tidak_hadir = ringkas.join(', ');
    r.absensi_json = JSON.stringify(absensi);
    r.updated_at = sekarang_();

    var tugasBaru = null;
    if (d.tugasBaru && String(d.tugasBaru.judul_tugas || '').trim() && !r.linked_assignment_id) {
      var t04 = tabel_('04_Master_Tugas');
      var obj = tugasBaruObj_(user, cfg, cid, d.tugasBaru, t04, {});
      tambahBanyak_(t04, [obj]);
      r.linked_assignment_id = obj.assignment_id;
      tugasBaru = tugasObj_(obj);
      segarkanRekap_([cfg], { kelas: [cid], t04: t04 });
    }
    if (r._row) ubah_(t06, r._row, r); else tambah_(t06, r);
    return { jurnal: jurnalObj_(r), tugas: tugasBaru };
  });
}

function aksiJurnalHapus_(user, d) {
  return kunci_(function () {
    var t06 = tabel_('06_Jurnal_Kelas');
    var r = t06.rows.filter(function (x) { return x.journal_id === d.journal_id && !ya_(x.is_deleted); })[0];
    if (!r) throw new Error('Jurnal tidak ditemukan.');
    var cfg = cfgAkses_(user, r.config_id);
    kelasAkses_(cfg, r.class_id);
    r.is_deleted = 'TRUE'; r.updated_at = sekarang_();
    ubah_(t06, r._row, r);
    return true;
  });
}

function aksiJurnalTimeline_(user, d) {
  var cfg = cfgAkses_(user, d.config_id);
  return tabel_('06_Jurnal_Kelas').rows.filter(function (r) {
    return r.config_id === cfg.config_id && !ya_(r.is_deleted) && cfg.kelas_diampu.indexOf(r.class_id) >= 0;
  }).map(jurnalObj_).sort(urutJurnalDesc_);
}

/* =================================================================== *
 *  PERANGKAT KELAS & WALI
 * =================================================================== */

function perangkatObj_(r) {
  return { perangkat_id: r.perangkat_id, class_id: r.class_id, jabatan: r.jabatan, mata_pelajaran: r.mata_pelajaran, student_id: r.student_id,
    nama_lengkap: r.nama_lengkap, no_whatsapp: r.no_whatsapp, catatan: r.catatan, updated_by: r.updated_by, updated_at: r.updated_at };
}

/** Direktori semua kelas: wali + seluruh perangkat kelas dalam satu panggilan (guru/admin). */
function aksiPerangkatSemua_() {
  var perKelas = siswaAktifPerKelas_();
  var per = {};
  master_('02_Perangkat_Kelas').rows.forEach(function (r) { (per[r.class_id] = per[r.class_id] || []).push(perangkatObj_(r)); });
  return master_('01_Master_Kelas').rows.map(function (r) {
    var o = kelasInfo_(r, (perKelas[r.class_id] || []).length);
    o.perangkat = per[r.class_id] || [];
    return o;
  });
}

function aksiPerangkatSimpan_(user, d) {
  var cid = String(d.class_id || '');
  wajibKelasUser_(user, cid);
  var jabatan = String(d.jabatan || '').trim();
  if (JABATAN.indexOf(jabatan) < 0) throw new Error('Jabatan harus salah satu dari: ' + JABATAN.join(', ') + '.');
  var nama = String(d.nama_lengkap || '').trim();
  var sid = String(d.student_id || '').trim();
  if (sid) {
    var s = (siswaAktifPerKelas_()[cid] || []).filter(function (x) { return x.student_id === sid; })[0];
    if (!s) throw new Error('Siswa tidak ada di kelas ' + cid + '.');
    if (!nama) nama = s.nama_lengkap;
  }
  if (!nama) throw new Error('Isi nama lengkap.');
  var wa = waNormal_(d.no_whatsapp);
  return kunci_(function () {
    var t = tabel_('02_Perangkat_Kelas');
    var r = null;
    if (d.perangkat_id) {
      r = t.rows.filter(function (x) { return x.perangkat_id === d.perangkat_id && x.class_id === cid; })[0];
      if (!r) throw new Error('Perangkat kelas tidak ditemukan.');
    } else r = { perangkat_id: 'PRK-' + idPendek_(), class_id: cid };
    r.jabatan = jabatan; r.mata_pelajaran = String(d.mata_pelajaran || '').trim(); r.student_id = sid; r.nama_lengkap = nama;
    r.no_whatsapp = wa; r.catatan = String(d.catatan || '').slice(0, 500); r.updated_by = user.email; r.updated_at = sekarang_();
    if (r._row) ubah_(t, r._row, r); else tambah_(t, r);
    bersihCache_('02_Perangkat_Kelas');
    return perangkatObj_(r);
  });
}

function aksiPerangkatHapus_(user, d) {
  return kunci_(function () {
    var t = tabel_('02_Perangkat_Kelas');
    var r = t.rows.filter(function (x) { return x.perangkat_id === d.perangkat_id; })[0];
    if (!r) throw new Error('Perangkat kelas tidak ditemukan.');
    wajibKelasUser_(user, r.class_id);
    t.sh.deleteRow(r._row);
    bersihCache_('02_Perangkat_Kelas');
    return true;
  });
}

function aksiWaliSimpan_(user, d) {
  var cid = String(d.class_id || '');
  wajibKelasUser_(user, cid);
  var w1 = waNormal_(d.wa_wali_1), w2 = waNormal_(d.wa_wali_2);
  return kunci_(function () {
    var t = tabel_('01_Master_Kelas');
    var r = t.rows.filter(function (x) { return x.class_id === cid; })[0];
    if (!r) throw new Error('Kelas tidak ditemukan.');
    r.wa_wali_1 = w1; r.wa_wali_2 = w2;
    ubah_(t, r._row, r);
    bersihCache_('01_Master_Kelas');
    return { class_id: cid, wa_wali_1: w1, wa_wali_2: w2 };
  });
}

/* =================================================================== *
 *  TUNGGAKAN & PENCARIAN (tanpa angka nilai)
 * =================================================================== */

function aksiTunggakan_(user, d) {
  var cfg = cfgAkses_(user, d.config_id);
  var ids = (d.class_ids && d.class_ids.length) ? KELAS.filter(function (k) { return d.class_ids.indexOf(k) >= 0; }) : cfg.kelas_diampu;
  ids.forEach(function (k) { kelasAkses_(cfg, k); });
  var perKelas = siswaAktifPerKelas_();
  var wali = {};
  master_('01_Master_Kelas').rows.forEach(function (r) {
    wali[r.class_id] = [r.wali_kelas_1, r.wali_kelas_2].filter(String).join(' & ');
  });
  var tugas = {};
  tabel_('04_Master_Tugas').rows.forEach(function (r) {
    if (r.config_id === cfg.config_id && !ya_(r.is_deleted) && ya_(r.lacak_pengumpulan)) tugas[r.assignment_id] = tugasObj_(r);
  });
  var perSiswa = {};            // student_id -> [tugas]
  tabel_('05_Nilai_Pengumpulan').rows.forEach(function (r) {
    if (String(r.status_pengumpulan).toUpperCase() !== 'B' || !tugas[r.assignment_id]) return;
    (perSiswa[r.student_id] = perSiswa[r.student_id] || []).push(tugas[r.assignment_id]);
  });
  var data = ids.map(function (cid) {
    var daftar = [];
    (perKelas[cid] || []).forEach(function (s) {
      var tg = perSiswa[s.student_id];
      if (!tg || tg.length === 0) return;
      tg = tg.filter(function (t) { return t.class_id === cid; }).sort(function (a, b) { return a.urutan - b.urutan; });
      if (!tg.length) return;
      daftar.push({ nama: s.nama_lengkap, no_urut: parseInt(s.no_urut, 10) || 0,
        tugas: tg.map(function (t) { return { judul: t.judul_tugas, bab: t.bab_label }; }) });
    });
    return { class_id: cid, wali: wali[cid] || '', siswa: daftar };
  });
  return { mapel: cfg.mata_pelajaran, guru: cfg.nama_guru, waktu: Utilities.formatDate(new Date(), CONFIG.TZ, 'dd/MM/yyyy HH:mm'), data: data };
}

function aksiCariSiswa_(user, d) {
  var q = normal_(d.q);
  if (!q) return [];
  var cfg = d.config_id ? cfgAkses_(user, d.config_id) : null;
  var boleh = {};
  if (cfg) cfg.kelas_diampu.forEach(function (k) { boleh[k] = true; });
  else KELAS.forEach(function (k) { if (kelasBolehUser_(user, k)) boleh[k] = true; });
  var hasil = [];
  var perKelas = siswaAktifPerKelas_();
  Object.keys(boleh).forEach(function (cid) {
    (perKelas[cid] || []).forEach(function (s) {
      if (normal_(s.nama_lengkap).indexOf(q) >= 0 || String(s.nis).indexOf(String(d.q).trim()) === 0) hasil.push(s);
    });
  });
  hasil = hasil.slice(0, 15);
  var tunggak = {};
  if (cfg && hasil.length) {
    var tugas = {};
    tabel_('04_Master_Tugas').rows.forEach(function (r) {
      if (r.config_id === cfg.config_id && !ya_(r.is_deleted)) tugas[r.assignment_id] = true;
    });
    tabel_('05_Nilai_Pengumpulan').rows.forEach(function (r) {
      if (String(r.status_pengumpulan).toUpperCase() === 'B' && tugas[r.assignment_id]) tunggak[r.student_id] = (tunggak[r.student_id] || 0) + 1;
    });
  }
  return hasil.map(function (s) { return { student_id: s.student_id, nama: s.nama_lengkap, class_id: s.class_id, tunggakan: tunggak[s.student_id] || 0 }; });
}

/* =================================================================== *
 *  PORTAL SISWA (Checklist-First: tanpa angka nilai kecuali diizinkan)
 * =================================================================== */

function statusChecklist_(n, tugas) {
  var st = n ? n.status : '';
  var adaNilai = !!n && n.nilai !== null;
  if (st === 'B') return 'belum';
  if (st === 'L') return 'terlambat';
  if (adaNilai && (st === 'T' || st === '')) return 'selesai';
  return 'menunggu';
}

function aksiSiswaPortal_(user) {
  var sRow = master_('03_Master_Siswa').rows.filter(function (r) { return r.student_id === user.student_id && ya_(r.status_aktif); })[0];
  if (!sRow) throw new Error('Data siswa tidak ditemukan atau nonaktif.');
  var cid = sRow.class_id;
  var mk = master_('01_Master_Kelas').rows.filter(function (r) { return r.class_id === cid; })[0] || {};
  var cfgs = cfgList_().filter(function (c) { return c.kelas_diampu.indexOf(cid) >= 0; });
  var tugasSemua = tabel_('04_Master_Tugas').rows.filter(function (r) { return r.class_id === cid && !ya_(r.is_deleted); }).map(tugasObj_);
  var nilaiSaya = {};
  tabel_('05_Nilai_Pengumpulan').rows.forEach(function (r) {
    if (r.student_id === sRow.student_id) nilaiSaya[r.assignment_id] = nilaiObj_(r);      // hanya baris milik siswa ini
  });
  var pjAll = master_('02_Perangkat_Kelas').rows.filter(function (r) { return r.class_id === cid && r.jabatan === 'PJ Mapel'; });
  var catatan = ya_(sRow.catatan_publik) && sRow.catatan_guru ? sRow.catatan_guru : '';

  var mapel = cfgs.map(function (cfg) {
    var tugas = tugasSemua.filter(function (t) { return t.config_id === cfg.config_id; }).sort(function (a, b) { return a.urutan - b.urutan; });
    var boleh = cfg.tampilkan_nilai_siswa;
    var rg = { total: tugas.length, selesai: 0, belum: 0, terlambat: 0, menunggu: 0 };
    var daftar = tugas.map(function (t) {
      var n = nilaiSaya[t.assignment_id];
      var sc = statusChecklist_(n, t);
      rg[sc]++;
      var o = { assignment_id: t.assignment_id, judul_tugas: t.judul_tugas, kategori: t.kategori, bab_label: t.bab_label,
        tenggat_waktu: t.tenggat_waktu, deskripsi_singkat: t.deskripsi_singkat, status_checklist: sc, updated_at: n ? n.updated_at : '' };
      if (boleh) o.nilai = n ? n.nilai : null;
      return o;
    });
    var m = { config_id: cfg.config_id, mata_pelajaran: cfg.mata_pelajaran, nama_guru: cfg.nama_guru, tampilkan_nilai: boleh,
      ringkasan: rg, tugas: daftar };
    var pj = pjAll.filter(function (p) { return normal_(p.mata_pelajaran) === normal_(cfg.mata_pelajaran); })[0] ||
      pjAll.filter(function (p) { return !p.mata_pelajaran; })[0];
    if (pj) m.pj_mapel = { nama: pj.nama_lengkap, wa: pj.no_whatsapp };
    if (boleh) {
      var pm = {};
      tugas.forEach(function (t) { if (nilaiSaya[t.assignment_id]) pm[t.assignment_id] = nilaiSaya[t.assignment_id]; });
      m.nilai_akhir = hitungSiswa_(cfg, tugas, pm).na;
    }
    if (catatan) m.catatan_publik = catatan;
    return m;
  });
  return {
    siswa: { nama: sRow.nama_lengkap, class_id: cid, nis: sRow.nis },
    kelas: { nama: mk.nama_kelas || ('Kelas ' + cid), wali: [mk.wali_kelas_1, mk.wali_kelas_2].filter(String).join(' & ') },
    mapel: mapel
  };
}

/* =================================================================== *
 *  FASE 2 — BUKU NILAI LENGKAP & IMPOR EXCEL
 * =================================================================== */

/** Semua kelas yang diampu satu konfigurasi dalam satu panggilan (untuk export Buku Nilai .xlsx). Tidak memuat PIN. */
function aksiBukuNilai_(user, d) {
  var cfg = cfgAkses_(user, d.config_id);
  var perKelas = siswaAktifPerKelas_();
  var mkAll = master_('01_Master_Kelas').rows;
  var tugasAll = tabel_('04_Master_Tugas').rows.filter(function (r) { return r.config_id === cfg.config_id && !ya_(r.is_deleted); }).map(tugasObj_);
  var idT = {};
  tugasAll.forEach(function (t) { idT[t.assignment_id] = true; });
  var nilaiAll = tabel_('05_Nilai_Pengumpulan').rows.filter(function (r) { return idT[r.assignment_id]; }).map(nilaiObj_);
  var kelas = KELAS.filter(function (k) { return cfg.kelas_diampu.indexOf(k) >= 0; }).map(function (cid) {
    var mk = mkAll.filter(function (r) { return r.class_id === cid; })[0] || { class_id: cid, nama_kelas: 'Kelas ' + cid };
    var siswa = (perKelas[cid] || []).map(siswaObj_).map(function (s) { delete s.catatan_guru; delete s.catatan_publik; return s; });
    var tugas = tugasAll.filter(function (t) { return t.class_id === cid; }).sort(function (a, b) { return a.urutan - b.urutan; });
    var idK = {};
    tugas.forEach(function (t) { idK[t.assignment_id] = true; });
    var nilai = nilaiAll.filter(function (n) { return idK[n.assignment_id] && (n.nilai !== null || n.status); }).map(function (n) {
      return { assignment_id: n.assignment_id, student_id: n.student_id, nilai: n.nilai, status: n.status };
    });
    return { class_id: cid, kelas: kelasInfo_(mk, siswa.length), siswa: siswa, tugas: tugas, nilai: nilai };
  });
  return { cfg: cfg, kelas: kelas, waktu: Utilities.formatDate(new Date(), CONFIG.TZ, 'dd/MM/yyyy HH:mm') };
}

/**
 * Impor dari Excel ke satu kelas: membuat tugas baru lalu mengisi nilainya.
 * d = { config_id, class_id, tugas:[{judul_tugas, kategori, bab_label, lacak_pengumpulan}], baris:[{student_id, nilai:[v per tugas]}] }
 * v: angka 0–100 (koma boleh), huruf T/L/B, atau kosong. Semua nilai divalidasi dulu sebelum apa pun ditulis.
 */
function aksiImporNilai_(user, d) {
  var cfg = cfgAkses_(user, d.config_id);
  var cid = String(d.class_id || '');
  kelasAkses_(cfg, cid);
  var tugas = Array.isArray(d.tugas) ? d.tugas : [];
  var baris = Array.isArray(d.baris) ? d.baris : [];
  if (!tugas.length) throw new Error('Tidak ada kolom tugas untuk diimpor.');
  if (tugas.length > 60) throw new Error('Maksimal 60 kolom tugas per impor.');
  var sid = {};
  (siswaAktifPerKelas_()[cid] || []).forEach(function (s) { sid[s.student_id] = true; });
  tugas.forEach(function (t, j) { if (!String(t.judul_tugas || '').trim()) throw new Error('Judul kolom ke-' + (j + 1) + ' kosong.'); });
  var dipakai = {};
  baris.forEach(function (b, i) {
    if (!sid[b.student_id]) throw new Error('Siswa pada baris ' + (i + 1) + ' tidak ada di kelas ' + cid + '.');
    if (dipakai[b.student_id]) throw new Error('Siswa yang sama muncul dua kali (baris ' + (i + 1) + ').');
    dipakai[b.student_id] = true;
    (b.nilai || []).forEach(function (v, j) {
      if (v && typeof v === 'object') {
        if (v.status && STATUS_VALID.indexOf(String(v.status).toUpperCase()) < 0) throw new Error('Status pada baris ' + (i + 1) + ' harus T, L, atau B.');
        v = v.nilai;
      }
      var x = String(v == null ? '' : v).trim();
      if (x === '' || /^[TLBtlb]$/.test(x)) return;
      var n = angka_(x);
      if (isNaN(n) || n < 0 || n > 100) throw new Error('Nilai "' + x + '" pada baris ' + (i + 1) + ', kolom "' + tugas[j].judul_tugas + '" harus 0–100 atau T/L/B.');
    });
  });
  var dibuat = kunci_(function () {
    var t04 = tabel_('04_Master_Tugas'), urutMax = {};
    var baru = tugas.map(function (t) { return tugasBaruObj_(user, cfg, cid, t, t04, urutMax); });
    tambahBanyak_(t04, baru);
    bersihCache_();
    return baru;
  });
  var items = [];
  baris.forEach(function (b) {
    (b.nilai || []).forEach(function (v, j) {
      if (!dibuat[j]) return;
      if (v && typeof v === 'object') {
        var it = { assignment_id: dibuat[j].assignment_id, student_id: b.student_id, nilai: v.nilai == null ? '' : String(v.nilai) };
        if (v.status) it.status = String(v.status).toUpperCase();
        items.push(it); return;
      }
      var x = String(v == null ? '' : v).trim();
      if (x === '') return;
      items.push({ assignment_id: dibuat[j].assignment_id, student_id: b.student_id, nilai: x });
    });
  });
  var hasil = items.length ? aksiNilaiBatch_(user, { config_id: cfg.config_id, class_id: cid, items: items }) : { rekap: null };
  return { tugas: dibuat.map(tugasObj_), sel: items.length, rekap: hasil.rekap };
}

/* =================================================================== *
 *  DIAGNOSTIK (admin)
 * =================================================================== */

function aksiDiagnostik_() {
  var ss = db_();
  var tab = {};
  Object.keys(SKEMA).forEach(function (n) {
    var sh = ss.getSheetByName(n);
    tab[n] = sh ? Math.max(sh.getLastRow() - 1, 0) : 'TIDAK ADA';
  });
  var bp = { ok: false };
  try {
    var b = bp_();
    bp = { ok: true, nama: b.getName(), kolomSiswa: b.getSheetByName('Siswa').getRange(1, 1, 1, b.getSheetByName('Siswa').getLastColumn()).getValues()[0],
      kolomPengguna: b.getSheetByName('Pengguna').getRange(1, 1, 1, b.getSheetByName('Pengguna').getLastColumn()).getValues()[0] };
  } catch (e) { bp.galat = String(e.message || e); }
  var perKelas = siswaAktifPerKelas_(), jumlah = {};
  Object.keys(perKelas).forEach(function (k) { jumlah[k] = perKelas[k].length; });
  return { database: ss.getUrl(), barisPerTab: tab, binaPrestasi: bp, siswaAktifPerKelas: jumlah,
    konfigurasiAktif: cfgList_().length, pinCadanganAda: !!PropertiesService.getScriptProperties().getProperty('PIN_CADANGAN_HASH') };
}
