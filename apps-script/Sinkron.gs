/**
 * =====================================================================
 *  SINKRON DUA ARAH — Spreadsheet guru (format Tracker Nilai) <-> web
 * ---------------------------------------------------------------------
 *  - Setiap konfigurasi mapel punya satu Google Sheet (Pengaturan, Rekap, tab per kelas),
 *    dibuat di Drive pemilik skrip dan dibagikan (edit) ke email guru.
 *  - Web -> Sheet : setiap simpan nilai / tugas / pengaturan langsung ditulis ke Sheet.
 *  - Sheet -> Web : perubahan di Sheet ditarik saat web membuka data (kelas, dashboard,
 *    portal siswa, sebelum simpan nilai) bila file berubah, ditambah sinkron berkala 10 menit.
 *  - Baris 3 (tersembunyi) menyimpan ID tugas, kolom B (tersembunyi) menyimpan ID siswa.
 *    Kolom tugas baru boleh ditambahkan langsung di Sheet: isi baris 6 dengan kode
 *    F:1 / S:1 / P:1 (kategori:bab, 0 = tanpa bab), ATS, atau ASAS, lalu judul di baris 7.
 *
 *  Jalankan sekali dari editor: siapkanSheetGuru()  (bisa diulang; melanjutkan yang belum).
 * =====================================================================
 */

var SINKRON = {
  FOLDER: 'Tracker Akademik — Spreadsheet Guru',
  CEK_DETIK: 10,            // jeda minimal pengecekan perubahan file per konfigurasi
  BATAS_JALAN_MS: 280000,   // batas aman satu eksekusi siapkanSheetGuru / sinkron berkala
  MENIT_BERKALA: 10
};
var SG = { ID_ROW: 3, GRP_ROW: 4, BAB_ROW: 5, KODE_ROW: 6, HEAD_ROW: 7, DATA_ROW: 8, COL_NO: 1, COL_ID: 2, COL_NAMA: 3, COL_RING: 4, COL_TUGAS: 11 };
var SG_RING = ['Rata-rata Formatif', 'Rata-rata Sumatif', 'Rata-rata Praktik / Proyek', 'Nilai Akhir', 'Status', 'Belum Mengumpulkan', 'Terlambat'];
var SG_STATUS = { T: 'Tepat Waktu', L: 'Terlambat', B: 'Belum Mengumpulkan' };
var SG_KODE = { formatif: 'F', sumatif: 'S', praktik: 'P' };
var SG_GRUP = { ats: 'ASESMEN SEMESTER', asas: 'ASESMEN SEMESTER', formatif: 'FORMATIF', sumatif: 'SUMATIF LINGKUP MATERI', praktik: 'PRAKTIK / PROYEK' };
var SG_BOBOT_NAMA = { formatif: 'BOBOT_FORMATIF', sumatif: 'BOBOT_SUMATIF', praktik: 'BOBOT_PRAKTIK', ats: 'BOBOT_ATS', asas: 'BOBOT_ASAS' };

/** Kait otomatis per aksi API (dipanggil dari api() di Code.gs). Galat sinkron tidak pernah menggagalkan aksi web. */
var KAIT_SINKRON = {
  kelas: { sebelum: function (u, d) { sgTarikId_(d.config_id, [d.class_id]); } },
  dashboard: { sebelum: function (u, d) { sgTarikId_(d.config_id); } },
  bukuNilai: { sebelum: function (u, d) { sgTarikId_(d.config_id); } },
  tunggakan: { sebelum: function (u, d) { sgTarikId_(d.config_id, d.class_ids && d.class_ids.length ? d.class_ids : null); } },
  nilaiBatch: {
    sebelum: function (u, d) { sgTarikId_(d.config_id, [d.class_id]); },
    sesudah: function (u, d) { sgTulisNilaiId_(d.config_id, d.class_id); }
  },
  tugasSimpan: { sesudah: function (u, d, h) { sgTulisKelasId_(d.config_id, (h.salinan || [h]).map(function (t) { return t.class_id; })); } },
  tugasHapus: { sesudah: function (u, d, h) { sgTulisKelasId_(h.config_id, [h.class_id]); } },
  tugasPulihkan: { sesudah: function (u, d, h) { sgTulisKelasId_(h.config_id, [h.class_id]); } },
  imporNilai: { sesudah: function (u, d) { sgTulisKelasId_(d.config_id, [d.class_id]); } },
  jurnalSimpan: { sesudah: function (u, d, h) { if (h && h.tugas) sgTulisKelasId_(d.config_id, [d.class_id]); } },
  konfigurasiSimpan: { sesudah: function (u, d, h) { sgSetelahKonfigurasi_(h.config_id); } },
  siswaPortal: {
    sebelum: function (u) {
      var cid = u.class_id;
      if (!cid) return;
      cfgList_().filter(function (c) { return c.sheet_id && c.kelas_diampu.indexOf(cid) >= 0; }).forEach(function (c) { sgTarik_(c, [cid]); });
    }
  }
};

function sinkronAman_(label, fn) {
  try { fn(); } catch (e) {
    var pesan = label + ': ' + (e && e.message ? e.message : e);
    Logger.log('Sinkron gagal — ' + pesan);
    try { PropertiesService.getScriptProperties().setProperty('SG_GALAT_TERAKHIR', sekarang_() + ' ' + pesan.slice(0, 400)); } catch (e2) { }
  }
}

/* ------------------------------------------------------------------ *
 *  Penanda perubahan file (Script Properties: SGCEK_<config_id> = ms)
 * ------------------------------------------------------------------ */
function sgPenanda_(cfgId) { return Number(PropertiesService.getScriptProperties().getProperty('SGCEK_' + cfgId) || 0); }
function sgSetPenanda_(cfgId, ms) { PropertiesService.getScriptProperties().setProperty('SGCEK_' + cfgId, String(ms)); }
/** Setelah web menulis ke Sheet: penanda = waktu ubah file sesudah tulis (bukan sebelum), agar tulisan sendiri tidak memicu tarik ulang. */
function sgPenandaSetelahTulis_(cfg) {
  SpreadsheetApp.flush();
  sgSetPenanda_(cfg.config_id, DriveApp.getFileById(cfg.sheet_id).getLastUpdated().getTime());
  sgLupakanCek_(cfg.config_id);
}
function sgBerubah_(cfg) {
  var cache = CacheService.getScriptCache(), k = 'sgcek_' + cfg.config_id;
  if (cache.get(k)) return false;
  cache.put(k, '1', SINKRON.CEK_DETIK);
  var lu = DriveApp.getFileById(cfg.sheet_id).getLastUpdated().getTime();
  return lu > sgPenanda_(cfg.config_id);
}
function sgLupakanCek_(cfgId) { CacheService.getScriptCache().remove('sgcek_' + cfgId); }

function sgCfg_(id) { return cfgList_().filter(function (c) { return c.config_id === id; })[0] || null; }
function sgTarikId_(id, kelas) { var c = sgCfg_(id); if (c && c.sheet_id) sgTarik_(c, kelas); }
function sgTulisKelasId_(id, kelas) { var c = sgCfg_(id); if (c && c.sheet_id) sgTulisKelas_(c, kelas); }
function sgTulisNilaiId_(id, cid) { var c = sgCfg_(id); if (c && c.sheet_id) sgTulisNilai_(c, cid); }

/* ------------------------------------------------------------------ *
 *  Data kelas dari DB untuk ditulis ke Sheet
 * ------------------------------------------------------------------ */
var SG_TABEL_ = null;   // tabel 04/05 terakhir dalam eksekusi ini (diisi terapkanNilai_ / sgTarik_) agar tidak dibaca ulang
function sgData_(cfg, kelas, t04, t05) {
  t04 = t04 || (SG_TABEL_ && SG_TABEL_.t04) || tabel_('04_Master_Tugas');
  t05 = t05 || (SG_TABEL_ && SG_TABEL_.t05) || tabel_('05_Nilai_Pengumpulan');
  var perKelas = siswaAktifPerKelas_();
  var tugasAll = t04.rows.filter(function (r) { return r.config_id === cfg.config_id && !ya_(r.is_deleted); }).map(tugasObj_);
  var idT = {};
  tugasAll.forEach(function (t) { idT[t.assignment_id] = true; });
  var nmap = {};
  t05.rows.forEach(function (r) { if (idT[r.assignment_id]) nmap[r.assignment_id + '|' + r.student_id] = nilaiObj_(r); });
  var out = {};
  kelas.forEach(function (cid) {
    out[cid] = { siswa: perKelas[cid] || [], tugas: tugasAll.filter(function (t) { return t.class_id === cid; }), nmap: nmap };
  });
  return out;
}

function sgBabNo_(b) { var m = String(b || '').match(/(\d+)/); return (!m || /tanpa/i.test(b)) ? 0 : +m[1]; }

/** Urutan kolom: ATS, ASAS, lalu Formatif, Sumatif, Praktik (per Bab naik, Tanpa Bab di akhir). */
function sgLayout_(tugas) {
  var urutKat = ['ats', 'asas', 'formatif', 'sumatif', 'praktik'];
  var ts = tugas.slice().sort(function (a, b) {
    var ka = urutKat.indexOf(a.kategori), kb = urutKat.indexOf(b.kategori);
    if (ka !== kb) return ka - kb;
    var ba = sgBabNo_(a.bab_label) || 9999, bb = sgBabNo_(b.bab_label) || 9999;
    return (ba - bb) || (a.urutan - b.urutan);
  });
  var cols = [], c = SG.COL_TUGAS;
  ts.forEach(function (t) {
    var spec = { t: t, col: c, statusCol: null };
    c++;
    if (t.lacak_pengumpulan) { spec.statusCol = c; c++; }
    cols.push(spec);
  });
  return { cols: cols, lastCol: Math.max(c - 1, SG.COL_TUGAS - 1) };
}

function sgCol_(col) {
  var s = '', n = col;
  while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
function sgA1_(row, col) {
  var s = '', n = col;
  while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s + row;
}

/** Ekspresi rata-rata satu kategori untuk baris r (rata per Bab dulu, Tanpa Bab berdiri sendiri). */
function sgEkspresiKategori_(specs, r) {
  if (!specs.length) return '""';
  var grup = {}, urut = [];
  specs.forEach(function (sp) {
    var b = sgBabNo_(sp.t.bab_label), key = b ? 'B' + b : 'T' + sp.col;
    if (!grup[key]) { grup[key] = []; urut.push(key); }
    grup[key].push(sp);
  });
  var kontrib = [], ada = [];
  urut.forEach(function (key) {
    var g = grup[key];
    var nilai = g.map(function (sp) { return sgA1_(r, sp.col); });
    var bm = g.filter(function (sp) { return sp.statusCol; }).map(function (sp) {
      return '(' + sgA1_(r, sp.statusCol) + '="Belum Mengumpulkan")*(' + sgA1_(r, sp.col) + '="")';
    });
    var n = '(COUNT(' + nilai.join(',') + ')' + (bm.length ? '+BM_NOL*(' + bm.join('+') + ')' : '') + ')';
    kontrib.push('IF(' + n + '>0,SUM(' + nilai.join(',') + ')/' + n + ',0)');
    ada.push('(' + n + '>0)');
  });
  return 'IF((' + ada.join('+') + ')=0,"",(' + kontrib.join('+') + ')/(' + ada.join('+') + '))';
}

/* ------------------------------------------------------------------ *
 *  Membuat & menulis Spreadsheet guru
 * ------------------------------------------------------------------ */
function sgFolder_() {
  var it = DriveApp.getFoldersByName(SINKRON.FOLDER);
  return it.hasNext() ? it.next() : DriveApp.createFolder(SINKRON.FOLDER);
}

/** Buat Sheet untuk konfigurasi bila belum ada; simpan sheet_id & sheet_url ke 00_Konfigurasi. */
function sgBuat_(cfg) {
  if (cfg.sheet_id) return cfg;
  pastikanKolomKonfigurasi_();
  var nama = 'Tracker Nilai ' + cfg.mata_pelajaran + ' — ' + String(cfg.nama_guru || cfg.email_guru).split(',')[0] + ' ' + cfg.tahun_pelajaran;
  var ss = SpreadsheetApp.create(nama);
  var file = DriveApp.getFileById(ss.getId());
  sinkronAman_('pindahFolder', function () { file.moveTo(sgFolder_()); });
  sinkronAman_('bagikan', function () { if (cfg.email_guru) file.addEditor(cfg.email_guru); });
  kunci_(function () {
    var t = tabel_('00_Konfigurasi');
    var r = t.rows.filter(function (x) { return x.config_id === cfg.config_id; })[0];
    if (!r) throw new Error('Konfigurasi tidak ditemukan.');
    r.sheet_id = ss.getId(); r.sheet_url = ss.getUrl();
    ubah_(t, r._row, r);
    bersihCache_('00_Konfigurasi');
  });
  cfg.sheet_id = ss.getId(); cfg.sheet_url = ss.getUrl();
  sgTulisSemua_(cfg, ss, true);
  return cfg;
}

/** Tulis ulang seluruh Sheet: Pengaturan, Rekap, dan semua tab kelas. */
function sgTulisSemua_(cfg, ss, baru) {
  ss = ss || SpreadsheetApp.openById(cfg.sheet_id);
  if (!baru) sgTarik_(cfg, null, { paksa: true });
  var mulai = Date.now();
  sgTulisPengaturan_(ss, cfg);
  var data = sgData_(cfg, cfg.kelas_diampu);
  cfg.kelas_diampu.forEach(function (cid) { sgTulisTab_(ss, cfg, cid, data[cid]); });
  sgTulisRekap_(ss, cfg, data);
  // tab kelas yang tidak diampu lagi dihapus; Sheet1 bawaan dihapus
  ss.getSheets().forEach(function (sh) {
    var n = sh.getName();
    if (n === 'Sheet1' || n === 'Lembar1' || (/^[789][A-Z]$/.test(n) && cfg.kelas_diampu.indexOf(n) < 0)) {
      sinkronAman_('hapusTab', function () { if (ss.getSheets().length > 1) ss.deleteSheet(sh); });
    }
  });
  sgUrutTab_(ss, cfg);
  sgPenandaSetelahTulis_(cfg);
}

function sgUrutTab_(ss, cfg) {
  sinkronAman_('urutTab', function () {
    var urut = ['Pengaturan', 'Rekap'].concat(cfg.kelas_diampu);
    urut.forEach(function (n, i) {
      var sh = ss.getSheetByName(n);
      if (sh && ss.setActiveSheet) { ss.setActiveSheet(sh); ss.moveActiveSheet(i + 1); }
    });
    var p = ss.getSheetByName('Pengaturan');
    if (p && ss.setActiveSheet) ss.setActiveSheet(p);
  });
}

function sgTab_(ss, nama) { return ss.getSheetByName(nama) || ss.insertSheet(nama); }

function sgTulisPengaturan_(ss, cfg) {
  var sh = sgTab_(ss, 'Pengaturan');
  sh.clear();
  var v = [
    ['Pengaturan Tracker Nilai', '', ''],
    [cfg.nama_sekolah || CONFIG.SCHOOL, '', ''],
    ['Tersinkron dengan web Tracker Akademik: perubahan di sini ikut tersimpan di web, dan sebaliknya.', '', ''],
    ['', '', ''],
    ['Identitas', '', ''],
    ['Mata pelajaran', cfg.mata_pelajaran, ''],
    ['Tahun pelajaran', cfg.tahun_pelajaran, ''],
    ['Semester', cfg.semester, ''],
    ['Guru pengampu', cfg.nama_guru, ''],
    ['', '', ''],
    ['Kriteria Ketuntasan', '', ''],
    ['KKTP (nilai minimal tuntas)', cfg.kktp, ''],
    ['Belum Mengumpulkan dihitung nilai 0', cfg.bm_dihitung_nol ? 'Ya' : 'Tidak', '=IF(B13="Ya",1,0)'],
    ['', '', ''],
    ['Bobot Nilai Akhir (%)', '', ''],
    ['Formatif', cfg.bobot_formatif, ''],
    ['Sumatif lingkup materi', cfg.bobot_sumatif, ''],
    ['Praktik / proyek', cfg.bobot_praktik, ''],
    ['ATS', cfg.bobot_ats, ''],
    ['ASAS', cfg.bobot_asas, ''],
    ['Jumlah bobot', '=SUM(B16:B20)', '=IF(B21=100,"Sesuai","Periksa: jumlah bobot belum 100")'],
    ['', '', ''],
    ['Petunjuk Pengisian', '', ''],
    ['1. Isi nilai 0–100 di kolom tugas pada tab kelas. Sel kosong dianggap belum dinilai.', '', ''],
    ['2. Pilih status di kolom Pengumpulan: Tepat Waktu, Terlambat, atau Belum Mengumpulkan.', '', ''],
    ['3. Semua isian di Sheet ini otomatis masuk ke web saat web dibuka, paling lambat 10 menit.', '', ''],
    ['4. Tugas baru: tambahkan di web, atau sisipkan kolom di tab kelas, isi baris 6 dengan kode F:1 / S:1 / P:1 (kategori:bab; 0 = tanpa bab), ATS, atau ASAS, lalu judul di baris 7.', '', ''],
    ['5. Menghapus tugas lakukan lewat web. Kolom yang dihapus manual di Sheet akan muncul kembali.', '', ''],
    ['6. Kolom Ringkasan Otomatis dan baris Rata-rata kelas berisi rumus; jangan diketik manual.', '', ''],
    ['7. Daftar peserta didik mengikuti data sekolah (Bina Prestasi). Jangan menambah atau menghapus baris siswa di sini.', '', ''],
    ['8. KKTP, kebijakan nilai 0, dan bobot di tab ini boleh diubah; perubahan ikut tersimpan di web bila jumlah bobot 100.', '', ''],
    ['', '', ''],
    ['ID konfigurasi', cfg.config_id, '']
  ];
  sh.getRange(1, 1, v.length, 3).setValues(v);
  PropertiesService.getScriptProperties().setProperty('SGPENG_' + cfg.config_id, sgJejakPeng_({ kktp: Number(cfg.kktp), bm: !!cfg.bm_dihitung_nol,
    bobot_formatif: Number(cfg.bobot_formatif), bobot_sumatif: Number(cfg.bobot_sumatif), bobot_praktik: Number(cfg.bobot_praktik), bobot_ats: Number(cfg.bobot_ats), bobot_asas: Number(cfg.bobot_asas) }));
  var nama = { MATA_PELAJARAN: 'B6', TAHUN_PELAJARAN: 'B7', SEMESTER: 'B8', NAMA_GURU: 'B9', KKTP: 'B12', BM_NOL: 'C13',
    BOBOT_FORMATIF: 'B16', BOBOT_SUMATIF: 'B17', BOBOT_PRAKTIK: 'B18', BOBOT_ATS: 'B19', BOBOT_ASAS: 'B20' };
  sinkronAman_('namedRange', function () { Object.keys(nama).forEach(function (n) { ss.setNamedRange(n, sh.getRange(nama[n])); }); });
  sinkronAman_('formatPengaturan', function () {
    sh.getRange('A1').setFontSize(16).setFontWeight('bold').setFontColor('#0B2A4A');
    sh.getRange('A3').setFontColor('#64748b').setFontStyle('italic');
    ['A5', 'A11', 'A15', 'A23'].forEach(function (a) { sh.getRange(a).setFontWeight('bold').setFontColor('#0B2A4A'); });
    sh.getRange('B6:B9').setBackground('#FFF9E6'); sh.getRange('B12:B13').setBackground('#FFF9E6'); sh.getRange('B16:B20').setBackground('#FFF9E6');
    sh.getRange('B6:B20').setBorder(true, true, true, true, false, false, '#cbd5e1', SpreadsheetApp.BorderStyle.SOLID);
    sh.getRange('B13').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Ya', 'Tidak'], true).build());
    sh.setColumnWidth(1, 300); sh.setColumnWidth(2, 260); sh.setColumnWidth(3, 260);
    sh.hideColumns(3); sh.getRange('C21').setFontColor('#64748b');
    sh.getRange('A33:B33').setFontColor('#94a3b8');
  });
}

/** Tulis ulang satu tab kelas (struktur + nilai + rumus + format). */
function sgTulisTab_(ss, cfg, cid, d) {
  var sh = sgTab_(ss, cid);
  var L = sgLayout_(d.tugas), cols = L.cols, n = d.siswa.length;
  var lastCol = Math.max(L.lastCol, SG.COL_TUGAS);
  var head = [];
  for (var i = 0; i < 7; i++) { var row = []; for (var c = 1; c <= lastCol; c++) row.push(''); head.push(row); }
  var setH = function (r, c, v) { head[r - 1][c - 1] = v; };
  setH(1, 1, '="Nilai "&MATA_PELAJARAN&" Kelas ' + cid + '"');
  setH(2, 1, CONFIG.SCHOOL); setH(2, SG.COL_NAMA, '="Semester "&SEMESTER&" Tahun Pelajaran "&TAHUN_PELAJARAN&"   |   "&NAMA_GURU');
  setH(SG.GRP_ROW, 1, 'PESERTA DIDIK'); setH(SG.GRP_ROW, SG.COL_RING, 'RINGKASAN OTOMATIS');
  setH(SG.KODE_ROW, 1, 'kode'); setH(SG.ID_ROW, 1, 'id');
  ['No', 'ID', 'Nama Peserta Didik'].concat(SG_RING).forEach(function (h, j) { setH(SG.HEAD_ROW, j + 1, h); });
  var grupLalu = '', babLalu = '';
  cols.forEach(function (sp) {
    var t = sp.t, b = sgBabNo_(t.bab_label), g = SG_GRUP[t.kategori] || 'FORMATIF';
    if (g !== grupLalu) { setH(SG.GRP_ROW, sp.col, g); grupLalu = g; babLalu = ''; }
    var babTxt = (t.kategori === 'ats' || t.kategori === 'asas') ? '' : (b ? 'BAB ' + b : 'TANPA BAB');
    if (babTxt && babTxt !== babLalu) { setH(SG.BAB_ROW, sp.col, babTxt); babLalu = babTxt; }
    setH(SG.ID_ROW, sp.col, t.assignment_id);
    setH(SG.KODE_ROW, sp.col, t.kategori === 'ats' ? 'ATS' : t.kategori === 'asas' ? 'ASAS' : SG_KODE[t.kategori] + ':' + b);
    setH(SG.HEAD_ROW, sp.col, t.judul_tugas + ((t.kategori === 'ats' || t.kategori === 'asas') ? '' : '\n' + (b ? 'Bab ' + b : 'Tanpa Bab')));
    if (sp.statusCol) { setH(SG.KODE_ROW, sp.statusCol, 'PK'); setH(SG.HEAD_ROW, sp.statusCol, 'Pengumpulan'); }
  });

  var perKat = { formatif: [], sumatif: [], praktik: [], ats: [], asas: [] };
  cols.forEach(function (sp) { (perKat[sp.t.kategori] || perKat.formatif).push(sp); });
  var c1 = sgCol_(SG.COL_TUGAS), cN = sgCol_(lastCol);
  var body = d.siswa.map(function (s, i) {
    var r = SG.DATA_ROW + i, row = [];
    for (var c = 1; c <= lastCol; c++) row.push('');
    row[0] = i + 1; row[1] = s.student_id; row[2] = s.nama_lengkap;
    var a = { formatif: sgA1_(r, 4), sumatif: sgA1_(r, 5), praktik: sgA1_(r, 6),
      ats: '(' + sgEkspresiKategori_(perKat.ats, r) + ')', asas: '(' + sgEkspresiKategori_(perKat.asas, r) + ')' };
    row[3] = '=' + sgEkspresiKategori_(perKat.formatif, r);
    row[4] = '=' + sgEkspresiKategori_(perKat.sumatif, r);
    row[5] = '=' + sgEkspresiKategori_(perKat.praktik, r);
    var adaB = [], jum = [];
    KATEGORI.forEach(function (k) {
      if (!perKat[k].length) return;
      adaB.push('IF(ISNUMBER(' + a[k] + '),' + SG_BOBOT_NAMA[k] + ',0)');
      jum.push('IF(ISNUMBER(' + a[k] + '),' + a[k] + '*' + SG_BOBOT_NAMA[k] + ',0)');
    });
    row[6] = adaB.length ? '=IF((' + adaB.join('+') + ')=0,"",ROUND((' + jum.join('+') + ')/(' + adaB.join('+') + '),0))' : '';
    row[7] = '=IF(' + sgA1_(r, 7) + '="","",IF(' + sgA1_(r, 7) + '>=KKTP,"Tuntas","Belum Tuntas"))';
    row[8] = '=COUNTIF(' + c1 + r + ':' + cN + r + ',"Belum Mengumpulkan")';
    row[9] = '=COUNTIF(' + c1 + r + ':' + cN + r + ',"Terlambat")';
    cols.forEach(function (sp) {
      var x = d.nmap[sp.t.assignment_id + '|' + s.student_id];
      row[sp.col - 1] = x && x.nilai !== null && x.nilai !== '' ? x.nilai : '';
      if (sp.statusCol) row[sp.statusCol - 1] = x && SG_STATUS[x.status] ? SG_STATUS[x.status] : '';
    });
    return row;
  });
  var foot = [];
  for (var c = 1; c <= lastCol; c++) foot.push('');
  foot[2] = 'Rata-rata kelas';
  if (n) {
    var r0 = SG.DATA_ROW, r1 = SG.DATA_ROW + n - 1;
    var avg = function (c) { var col = sgCol_(c); return '=IFERROR(ROUND(AVERAGE(' + col + r0 + ':' + col + r1 + '),1),"")'; };
    [4, 5, 6, 7].forEach(function (c) { foot[c - 1] = avg(c); });
    foot[7] = '=COUNTIF(H' + r0 + ':H' + r1 + ',"Tuntas")&" tuntas"';
    foot[8] = '=SUM(I' + r0 + ':I' + r1 + ')'; foot[9] = '=SUM(J' + r0 + ':J' + r1 + ')';
    cols.forEach(function (sp) { foot[sp.col - 1] = avg(sp.col); });
  }

  sh.clear();
  sinkronAman_('hapusAturan', function () { sh.setConditionalFormatRules([]); sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations(); });
  sh.getRange(1, 1, 7, lastCol).setValues(head);
  if (n) sh.getRange(SG.DATA_ROW, 1, n, lastCol).setValues(body);
  sh.getRange(SG.DATA_ROW + n, 1, 1, lastCol).setValues([foot]);
  sgFormatTab_(sh, cols, n, lastCol);
}

function sgFormatTab_(sh, cols, n, lastCol) {
  sinkronAman_('formatTab', function () {
    var r0 = SG.DATA_ROW, rows = Math.max(n, 1);
    sh.setFrozenRows(SG.HEAD_ROW); sh.setFrozenColumns(SG.COL_NAMA);
    sh.hideRows(SG.ID_ROW); sh.hideColumns(SG.COL_ID);
    sh.getRange('A1').setFontSize(15).setFontWeight('bold').setFontColor('#0B2A4A');
    sh.getRange(2, 1, 1, lastCol).setFontColor('#64748b');
    sh.getRange(SG.GRP_ROW, 1, 1, lastCol).setFontWeight('bold').setFontColor('#ffffff').setBackground('#0B2A4A');
    sh.getRange(SG.BAB_ROW, 1, 1, lastCol).setFontWeight('bold').setFontColor('#0B2A4A').setBackground('#E0ECF8');
    sh.getRange(SG.KODE_ROW, 1, 1, lastCol).setFontColor('#94a3b8').setFontSize(8).setBackground('#F8FAFC');
    sh.getRange(SG.HEAD_ROW, 1, 1, lastCol).setFontWeight('bold').setWrap(true).setVerticalAlignment('middle').setHorizontalAlignment('center').setBackground('#F3F7FB');
    sh.getRange(SG.HEAD_ROW, SG.COL_RING, 1, 7).setBackground('#FEF3C7');
    sh.setRowHeight(SG.HEAD_ROW, 54);
    sh.getRange(r0, SG.COL_RING, rows, 7).setBackground('#FFFBEB').setNumberFormat('0.#');
    sh.getRange(r0 + n, 1, 1, lastCol).setFontWeight('bold').setBackground('#E2E8F0');
    sh.setColumnWidth(1, 40); sh.setColumnWidth(SG.COL_NAMA, 240);
    for (var c = SG.COL_RING; c <= lastCol; c++) sh.setColumnWidth(c, 96);
    sh.getRange(SG.GRP_ROW, 1, n + 5, lastCol).setBorder(true, true, true, true, true, true, '#d6dee8', SpreadsheetApp.BorderStyle.SOLID);
    if (!n) return;
    var aturan = [];
    var sel = function (c) { return sh.getRange(r0, c, n, 1); };
    var dvNilai = SpreadsheetApp.newDataValidation().requireNumberBetween(0, 100).setAllowInvalid(false).setHelpText('Isi angka 0–100').build();
    var dvStatus = SpreadsheetApp.newDataValidation().requireValueInList([SG_STATUS.T, SG_STATUS.L, SG_STATUS.B], true).build();
    cols.forEach(function (sp) {
      var a = sgA1_(r0, sp.col);
      sel(sp.col).setDataValidation(dvNilai);
      aturan.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND(ISNUMBER(' + a + '),' + a + '<INDIRECT("KKTP"))').setBackground('#FEE2E2').setFontColor('#B91C1C').setRanges([sel(sp.col)]).build());
      if (sp.statusCol) {
        var st = sgA1_(r0, sp.statusCol);
        sel(sp.statusCol).setDataValidation(dvStatus);
        aturan.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=' + st + '="Belum Mengumpulkan"').setBackground('#FEE2E2').setRanges([sel(sp.col)]).build());
        aturan.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=' + st + '="Terlambat"').setBackground('#FEF3C7').setRanges([sel(sp.col)]).build());
        aturan.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND(ISNUMBER(' + a + '),' + st + '="Tepat Waktu")').setBackground('#D1FAE5').setRanges([sel(sp.col)]).build());
        aturan.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(SG_STATUS.T).setBackground('#D1FAE5').setFontColor('#047857').setRanges([sel(sp.statusCol)]).build());
        aturan.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(SG_STATUS.L).setBackground('#FEF3C7').setFontColor('#B45309').setRanges([sel(sp.statusCol)]).build());
        aturan.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(SG_STATUS.B).setBackground('#FEE2E2').setFontColor('#B91C1C').setRanges([sel(sp.statusCol)]).build());
        sh.setColumnWidth(sp.statusCol, 130);
      }
    });
    aturan.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Tuntas').setBackground('#D1FAE5').setFontColor('#047857').setRanges([sel(8)]).build());
    aturan.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Belum Tuntas').setBackground('#FEE2E2').setFontColor('#B91C1C').setRanges([sel(8)]).build());
    aturan.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND(ISNUMBER(D' + r0 + '),D' + r0 + '<INDIRECT("KKTP"))').setFontColor('#B91C1C').setRanges([sh.getRange(r0, 4, n, 4)]).build());
    sh.setConditionalFormatRules(aturan);
  });
}

function sgTulisRekap_(ss, cfg, data) {
  var sh = sgTab_(ss, 'Rekap');
  sh.clear();
  var v = [['="Rekap "&MATA_PELAJARAN', '', '', '', '', '', '', '', ''],
    ['="' + (cfg.nama_sekolah || CONFIG.SCHOOL) + '   |   Semester "&SEMESTER&" "&TAHUN_PELAJARAN&"   |   KKTP "&KKTP', '', '', '', '', '', '', '', ''],
    ['', '', '', '', '', '', '', '', ''], ['', '', '', '', '', '', '', '', ''],
    ['KELAS', 'PESERTA DIDIK', 'RATA-RATA NILAI AKHIR', 'TUNTAS', 'BELUM TUNTAS', 'BELUM ADA NILAI', 'PERSENTASE TUNTAS', 'BELUM MENGUMPULKAN', 'TERLAMBAT']];
  var baris7 = [], baris8 = [];
  cfg.kelas_diampu.forEach(function (cid) {
    var n = data[cid].siswa.length, r = v.length + 1, q = "'" + cid + "'!", r0 = SG.DATA_ROW, r1 = SG.DATA_ROW + Math.max(n, 1) - 1;
    v.push(['Kelas ' + cid, n,
      '=IFERROR(ROUND(AVERAGE(' + q + 'G' + r0 + ':G' + r1 + '),1),"")',
      '=COUNTIF(' + q + 'H' + r0 + ':H' + r1 + ',"Tuntas")', '=COUNTIF(' + q + 'H' + r0 + ':H' + r1 + ',"Belum Tuntas")',
      '=B' + r + '-D' + r + '-E' + r, '=IF(D' + r + '+E' + r + '=0,"",D' + r + '/(D' + r + '+E' + r + '))',
      '=SUM(' + q + 'I' + r0 + ':I' + r1 + ')', '=SUM(' + q + 'J' + r0 + ':J' + r1 + ')']);
    (cid.charAt(0) === '7' ? baris7 : baris8).push(r);
  });
  var agg = function (lbl, rs) {
    if (!rs.length) return;
    var r = v.length + 1, s = function (col) { return '=' + rs.map(function (x) { return col + x; }).join('+'); };
    v.push([lbl, s('B'), '=IFERROR(ROUND((' + rs.map(function (x) { return 'IF(ISNUMBER(C' + x + '),C' + x + '*(D' + x + '+E' + x + '),0)'; }).join('+') + ')/(' + rs.map(function (x) { return 'D' + x + '+E' + x; }).join('+') + '),1),"")',
      s('D'), s('E'), s('F'), '=IF(D' + r + '+E' + r + '=0,"",D' + r + '/(D' + r + '+E' + r + '))', s('H'), s('I')]);
  };
  agg('Seluruh Kelas 7', baris7); agg('Seluruh Kelas 8', baris8); agg('Seluruh Kelas', baris7.concat(baris8));
  v.push(['', '', '', '', '', '', '', '', ''], ['Tunggakan (Belum Mengumpulkan) dan keterlambatan dihitung per tugas.', '', '', '', '', '', '', '', '']);
  sh.getRange(1, 1, v.length, 9).setValues(v);
  sinkronAman_('formatRekap', function () {
    sh.getRange('A1').setFontSize(15).setFontWeight('bold').setFontColor('#0B2A4A');
    sh.getRange(5, 1, 1, 9).setFontWeight('bold').setFontColor('#ffffff').setBackground('#0B2A4A').setWrap(true);
    sh.getRange(6, 7, v.length, 1).setNumberFormat('0%');
    var akhir = 6 + cfg.kelas_diampu.length;
    sh.getRange(akhir, 1, v.length - akhir - 1, 9).setFontWeight('bold').setBackground('#E2E8F0');
    sh.setColumnWidth(1, 160); for (var c = 2; c <= 9; c++) sh.setColumnWidth(c, 120);
    sh.setFrozenRows(5);
  });
}

/** Web -> Sheet untuk beberapa kelas: tarik dulu perubahan Sheet, lalu tulis ulang tab + Rekap. */
function sgTulisKelas_(cfg, kelas) {
  var ss = SpreadsheetApp.openById(cfg.sheet_id);
  sgTarik_(cfg, kelas, { paksa: true, ss: ss });
  var mulai = Date.now();
  var cfgBaru = sgCfg_(cfg.config_id) || cfg;
  var data = sgData_(cfgBaru, cfgBaru.kelas_diampu);
  kelas.forEach(function (cid) { if (cfgBaru.kelas_diampu.indexOf(cid) >= 0) sgTulisTab_(ss, cfgBaru, cid, data[cid]); });
  sgTulisRekap_(ss, cfgBaru, data);
  sgPenandaSetelahTulis_(cfg);
}

/** Web -> Sheet setelah simpan nilai: cukup tulis blok isian bila struktur tab masih sama; selain itu tulis ulang tab. */
function sgTulisNilai_(cfg, cid) {
  var ss = SpreadsheetApp.openById(cfg.sheet_id);
  var sh = ss.getSheetByName(cid);
  var d = sgData_(cfg, [cid])[cid];
  var L = sgLayout_(d.tugas), n = d.siswa.length;
  var cocok = false;
  if (sh && L.cols.length && n) {
    var ids = sh.getRange(SG.ID_ROW, SG.COL_TUGAS, 1, L.lastCol - SG.COL_TUGAS + 1).getValues()[0];
    var sid = sh.getRange(SG.DATA_ROW, SG.COL_ID, n + 1, 1).getValues().map(function (r) { return String(r[0]); });
    cocok = L.cols.every(function (sp) { return String(ids[sp.col - SG.COL_TUGAS]) === sp.t.assignment_id; }) &&
      d.siswa.every(function (s, i) { return sid[i] === s.student_id; }) && !sid[n] &&
      sh.getLastColumn() <= L.lastCol + 1;
  }
  var mulai = Date.now();
  if (!cocok) { sgTulisTab_(ss, cfg, cid, d); sgPenandaSetelahTulis_(cfg); return; }
  var w = L.lastCol - SG.COL_TUGAS + 1;
  var blok = d.siswa.map(function (s) {
    var row = []; for (var j = 0; j < w; j++) row.push('');
    L.cols.forEach(function (sp) {
      var x = d.nmap[sp.t.assignment_id + '|' + s.student_id];
      row[sp.col - SG.COL_TUGAS] = x && x.nilai !== null && x.nilai !== '' ? x.nilai : '';
      if (sp.statusCol) row[sp.statusCol - SG.COL_TUGAS] = x && SG_STATUS[x.status] ? SG_STATUS[x.status] : '';
    });
    return row;
  });
  sh.getRange(SG.DATA_ROW, SG.COL_TUGAS, n, w).setValues(blok);
  sgPenandaSetelahTulis_(cfg);
}

/* ------------------------------------------------------------------ *
 *  Sheet -> web
 * ------------------------------------------------------------------ */
function sgTeksStatus_(x) {
  var s = String(x == null ? '' : x).trim().toLowerCase();
  if (!s) return '';
  if (s === 'tepat waktu' || s === 't') return 'T';
  if (s === 'terlambat' || s === 'l') return 'L';
  if (s === 'belum mengumpulkan' || s === 'b') return 'B';
  return null;
}
function sgNilaiSel_(x) {
  if (x === '' || x === null || x === undefined) return '';
  var n = typeof x === 'number' ? x : angka_(String(x).trim());
  if (isNaN(n) || n < 0 || n > 100) return null;
  return bulat2_(n);
}

/** Baca satu tab kelas Sheet menjadi struktur kolom & isian. */
function sgBacaTab_(sh) {
  var v = sh.getDataRange().getValues();
  if (v.length < SG.HEAD_ROW) return null;
  var idRow = v[SG.ID_ROW - 1] || [], kode = v[SG.KODE_ROW - 1] || [], head = v[SG.HEAD_ROW - 1] || [], grp = v[SG.GRP_ROW - 1] || [], bab = v[SG.BAB_ROW - 1] || [];
  var kolom = [], grpLalu = '', babLalu = '';
  for (var c = SG.COL_TUGAS - 1; c < head.length; c++) {
    if (String(grp[c] || '').trim()) grpLalu = String(grp[c]).trim();
    if (String(bab[c] || '').trim()) babLalu = String(bab[c]).trim();
    var k = String(kode[c] || '').trim().toUpperCase(), judul = String(head[c] || '').split('\n')[0].trim();
    if (k === 'PK' || /^pengumpulan$/i.test(judul)) continue;
    var id = String(idRow[c] || '').trim();
    var adaStatus = c + 1 < head.length && (String(kode[c + 1] || '').trim().toUpperCase() === 'PK' || /^pengumpulan$/i.test(String(head[c + 1] || '').trim()));
    var m = k.match(/^([FSP])\s*:\s*(\d+)$/);
    if (!id && !judul) continue;
    if (!id && !m && k !== 'ATS' && k !== 'ASAS') {
      // kolom baru tanpa kode: tebak dari grup & bab di atasnya
      var g = grpLalu.toUpperCase();
      m = null;
      k = /ASESMEN/.test(g) ? (/ASAS|AKHIR/i.test(judul) ? 'ASAS' : 'ATS') : /SUMATIF/.test(g) ? 'S:' : /PRAKTIK|PROYEK/.test(g) ? 'P:' : 'F:';
      if (/:$/.test(k)) { var bn = (String(head[c]).match(/bab\s*(\d+)/i) || babLalu.match(/(\d+)/) || [0, 0])[1]; k = k + bn; m = k.match(/^([FSP]):(\d+)$/); }
    }
    kolom.push({ col: c, id: id, judul: judul.slice(0, 200), statusCol: adaStatus ? c + 1 : -1,
      kategori: m ? { F: 'formatif', S: 'sumatif', P: 'praktik' }[m[1]] : (k === 'ASAS' ? 'asas' : 'ats'),
      bab: m ? (+m[2] > 0 ? 'Bab ' + (+m[2]) : 'Tanpa Bab') : 'Tanpa Bab' });
  }
  var baris = [];
  for (var r = SG.DATA_ROW - 1; r < v.length; r++) {
    var sid = String(v[r][SG.COL_ID - 1] || '').trim();
    if (!sid) continue;
    baris.push({ student_id: sid, sel: v[r] });
  }
  return { kolom: kolom, baris: baris };
}

function sgJejakPeng_(o) { return [o.kktp, o.bm ? 1 : 0, o.bobot_formatif, o.bobot_sumatif, o.bobot_praktik, o.bobot_ats, o.bobot_asas].join('|'); }
function sgBacaPengaturan_(ss) {
  var sh = ss.getSheetByName('Pengaturan');
  if (!sh) return null;
  var v = sh.getRange(12, 2, 9, 1).getValues().map(function (r) { return r[0]; });
  var o = { kktp: angka_(v[0]), bm: String(v[1]).trim().toLowerCase() === 'ya',
    bobot_formatif: angka_(v[4]), bobot_sumatif: angka_(v[5]), bobot_praktik: angka_(v[6]), bobot_ats: angka_(v[7]), bobot_asas: angka_(v[8]) };
  var total = o.bobot_formatif + o.bobot_sumatif + o.bobot_praktik + o.bobot_ats + o.bobot_asas;
  if (isNaN(o.kktp) || o.kktp < 0 || o.kktp > 100 || isNaN(total) || Math.abs(total - 100) > 0.0001) return null;
  return o;
}

/**
 * Tarik perubahan Sheet ke DB untuk kelas tertentu (null = semua kelas diampu).
 * opsi.paksa: lewati cek perubahan file. Mengembalikan true bila ada yang ditulis ke DB.
 */
function sgTarik_(cfg, kelas, opsi) {
  opsi = opsi || {};
  if (!cfg || !cfg.sheet_id) return false;
  if (!opsi.paksa && !sgBerubah_(cfg)) return false;
  var mulai = Date.now();
  var ss = opsi.ss || SpreadsheetApp.openById(cfg.sheet_id);
  kelas = (kelas || cfg.kelas_diampu).filter(function (k) { return cfg.kelas_diampu.indexOf(k) >= 0; });
  var bacaan = {};
  kelas.forEach(function (cid) { var sh = ss.getSheetByName(cid); bacaan[cid] = sh ? sgBacaTab_(sh) : null; });
  var peng = sgBacaPengaturan_(ss);
  if (peng && sgJejakPeng_(peng) === PropertiesService.getScriptProperties().getProperty('SGPENG_' + cfg.config_id)) peng = null;   // tidak diubah guru di Sheet
  var perKelas = siswaAktifPerKelas_();
  var userSheet = { email: 'sheet:' + cfg.email_guru, nama: cfg.nama_guru, peran: 'guru' };
  var perluTulisUlang = [], perluNilai = [], adaUbah = false;

  kunci_(function () {
    if (peng) {
      var t00 = tabel_('00_Konfigurasi');
      var rc = t00.rows.filter(function (x) { return x.config_id === cfg.config_id; })[0];
      if (rc && (Number(rc.kktp) !== peng.kktp || ya_(rc.bm_dihitung_nol) !== peng.bm ||
        KATEGORI.some(function (k) { return Number(rc['bobot_' + k]) !== peng['bobot_' + k]; }))) {
        rc.kktp = peng.kktp; rc.bm_dihitung_nol = boolTeks_(peng.bm);
        KATEGORI.forEach(function (k) { rc['bobot_' + k] = peng['bobot_' + k]; });
        rc.updated_at = sekarang_();
        ubah_(t00, rc._row, rc);
        bersihCache_('00_Konfigurasi');
        cfg = cfgObj_(rc);
        adaUbah = true;
      }
    }
    var t04 = tabel_('04_Master_Tugas'), t05 = tabel_('05_Nilai_Pengumpulan');
    SG_TABEL_ = { t04: t04, t05: t05 };
    var tugasCfg = {};
    t04.rows.forEach(function (r) { if (r.config_id === cfg.config_id) tugasCfg[r.assignment_id] = tugasObj_(r); });
    var idx = {};
    t05.rows.forEach(function (r) { idx[r.assignment_id + '|' + r.student_id] = nilaiObj_(r); });

    kelas.forEach(function (cid) {
      var b = bacaan[cid], roster = perKelas[cid] || [];
      if (!b) { perluTulisUlang.push(cid); return; }
      var sidSet = {};
      roster.forEach(function (s) { sidSet[s.student_id] = true; });
      var sheetSid = b.baris.map(function (x) { return x.student_id; });
      if (sheetSid.length !== roster.length || roster.some(function (s, i) { return sheetSid[i] !== s.student_id; })) perluTulisUlang.push(cid);
      // kolom baru di Sheet -> tugas baru
      var urutMax = {}, baru = [];
      b.kolom.forEach(function (k) {
        if (k.id && tugasCfg[k.id]) return;
        if (k.id && !tugasCfg[k.id]) { k.abaikan = true; return; }
        var adaIsi = b.baris.some(function (x) { return x.sel[k.col] !== '' || (k.statusCol >= 0 && x.sel[k.statusCol] !== ''); });
        if (!k.judul && !adaIsi) { k.abaikan = true; return; }
        var t = tugasBaruObj_(userSheet, cfg, cid, { judul_tugas: k.judul || 'Tugas baru', kategori: k.kategori, bab_label: k.bab,
          lacak_pengumpulan: k.statusCol >= 0 }, t04, urutMax);
        baru.push(t); k.id = t.assignment_id; tugasCfg[t.assignment_id] = tugasObj_(t);
      });
      if (baru.length) { tambahBanyak_(t04, baru); perluTulisUlang.push(cid); adaUbah = true; }
      // bandingkan isian
      var items = [], autoT = false;
      b.kolom.forEach(function (k) {
        if (k.abaikan || !k.id) return;
        var tg = tugasCfg[k.id];
        if (!tg || tg.is_deleted || tg.class_id !== cid) return;
        b.baris.forEach(function (x) {
          if (!sidSet[x.student_id]) return;
          var nv = sgNilaiSel_(x.sel[k.col]);
          if (nv === null) return;                                   // isian tidak valid: dibiarkan, tidak ditarik
          var lama = idx[k.id + '|' + x.student_id] || { nilai: null, status: '' };
          var lamaN = lama.nilai === null || lama.nilai === '' ? '' : Number(lama.nilai);
          var sv = k.statusCol >= 0 ? sgTeksStatus_(x.sel[k.statusCol]) : (lama.status || '');
          if (sv === null) sv = lama.status || '';
          var nilaiBeda = !(nv === '' && lamaN === '') && !(nv !== '' && lamaN !== '' && Math.abs(nv - lamaN) < 1e-9);
          if (!nilaiBeda && sv === (lama.status || '')) return;
          if (nv !== '' && sv === '' && tg.lacak_pengumpulan) autoT = true;
          items.push({ assignment_id: k.id, student_id: x.student_id, nilai: nv === '' ? '' : nv, status: sv });
        });
      });
      if (items.length) {
        terapkanNilai_(userSheet, cfg, cid, items, sidSet, { t04: t04, t05: t05 });
        adaUbah = true;
        if (autoT) perluNilai.push(cid);
      } else if (baru.length) {
        segarkanRekap_([cfg], { kelas: [cid], t04: t04, t05: t05 });
      }
    });
    if (adaUbah && peng) segarkanRekap_([cfg], { t04: t04, t05: t05 });
  });
  sgSetPenanda_(cfg.config_id, mulai);
  // struktur / status otomatis perlu dikembalikan ke Sheet
  if (perluTulisUlang.length || perluNilai.length) {
    var data = sgData_(cfg, cfg.kelas_diampu);
    perluTulisUlang.forEach(function (cid) { sgTulisTab_(ss, cfg, cid, data[cid]); });
    perluNilai.forEach(function (cid) { if (perluTulisUlang.indexOf(cid) < 0) sgTulisTab_(ss, cfg, cid, data[cid]); });
    sgTulisRekap_(ss, cfg, data);
    sgPenandaSetelahTulis_(cfg);
  }
  return adaUbah;
}

/* ------------------------------------------------------------------ *
 *  Pengaturan web berubah / konfigurasi baru
 * ------------------------------------------------------------------ */
function sgSetelahKonfigurasi_(cfgId) {
  var cfg = sgCfg_(cfgId);
  if (!cfg) return;
  if (!cfg.sheet_id) { sgBuat_(cfg); return; }
  var ss = SpreadsheetApp.openById(cfg.sheet_id);
  sgTarik_(cfg, null, { paksa: true, ss: ss });
  cfg = sgCfg_(cfgId);
  var mulai = Date.now();
  sgTulisPengaturan_(ss, cfg);
  var data = sgData_(cfg, cfg.kelas_diampu);
  cfg.kelas_diampu.forEach(function (cid) { if (!ss.getSheetByName(cid)) sgTulisTab_(ss, cfg, cid, data[cid]); });
  sgTulisRekap_(ss, cfg, data);
  ss.getSheets().forEach(function (sh) {
    var n = sh.getName();
    if (/^[789][A-Z]$/.test(n) && cfg.kelas_diampu.indexOf(n) < 0) sinkronAman_('hapusTab', function () { ss.deleteSheet(sh); });
  });
  sgUrutTab_(ss, cfg);
  sgPenandaSetelahTulis_(cfg);
}

/* ------------------------------------------------------------------ *
 *  Aksi web tambahan
 * ------------------------------------------------------------------ */
/** Guru/admin: sinkron penuh sekarang (tarik lalu tulis ulang semua tab). Membuat Sheet bila belum ada. */
function aksiSheetSinkron_(user, d) {
  var cfg = cfgAkses_(user, d.config_id);
  if (!cfg.sheet_id) sgBuat_(cfg); else sgTulisSemua_(cfg);
  var c = sgCfg_(cfg.config_id);
  return { sheet_url: c.sheet_url, sheet_id: c.sheet_id, waktu: sekarang_() };
}

/* ------------------------------------------------------------------ *
 *  Fungsi editor / trigger
 * ------------------------------------------------------------------ */
function pastikanKolomKonfigurasi_() {
  var sh = db_().getSheetByName('00_Konfigurasi');
  var h = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(function (x) { return String(x).trim(); });
  var kurang = SKEMA['00_Konfigurasi'].filter(function (k) { return h.indexOf(k) < 0; });
  if (kurang.length) sh.getRange(1, h.length + 1, 1, kurang.length).setValues([kurang]);
  bersihCache_('00_Konfigurasi');
}

/** Jalankan dari editor: buat Sheet untuk semua konfigurasi yang belum punya, lalu pasang sinkron berkala. Bisa diulang. */
function siapkanSheetGuru() {
  var mulai = Date.now();
  pastikanKolomKonfigurasi_();
  var dibuat = 0, sisa = 0;
  cfgList_().forEach(function (cfg) {
    if (cfg.sheet_id) return;
    if (Date.now() - mulai > SINKRON.BATAS_JALAN_MS) { sisa++; return; }
    try { sgBuat_(cfg); dibuat++; Logger.log('Dibuat: ' + cfg.mata_pelajaran + ' — ' + cfg.nama_guru + ' → ' + cfg.sheet_url); }
    catch (e) { Logger.log('Gagal ' + cfg.config_id + ': ' + e.message); sisa++; }
  });
  pasangSinkronBerkala();
  Logger.log('Selesai: ' + dibuat + ' Sheet dibuat' + (sisa ? ', ' + sisa + ' belum (jalankan siapkanSheetGuru lagi)' : '') + '.');
}

function pasangSinkronBerkala() {
  var ada = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'sinkronSemuaSheet'; });
  if (!ada) ScriptApp.newTrigger('sinkronSemuaSheet').timeBased().everyMinutes(SINKRON.MENIT_BERKALA).create();
}

/** Trigger berkala: tarik semua Sheet guru yang berubah. */
function sinkronSemuaSheet() {
  var mulai = Date.now();
  cfgList_().forEach(function (cfg) {
    if (!cfg.sheet_id || Date.now() - mulai > SINKRON.BATAS_JALAN_MS) return;
    sgLupakanCek_(cfg.config_id);
    sinkronAman_('berkala ' + cfg.config_id, function () { sgTarik_(cfg); });
  });
}

/** Jalankan dari editor bila perlu: tulis ulang semua Spreadsheet guru (setelah tarik perubahan). Bisa diulang. */
function rapikanSemuaSheet() {
  var mulai = Date.now(), n = 0;
  var props = PropertiesService.getScriptProperties();
  cfgList_().forEach(function (cfg) {
    if (!cfg.sheet_id || Date.now() - mulai > SINKRON.BATAS_JALAN_MS) return;
    if (props.getProperty('SGRAPI_' + cfg.config_id) === props.getProperty('SGRAPI_VERSI')) return;
    sinkronAman_('rapikan ' + cfg.config_id, function () { sgTulisSemua_(cfg); n++; props.setProperty('SGRAPI_' + cfg.config_id, props.getProperty('SGRAPI_VERSI')); });
  });
  Logger.log('Dirapikan: ' + n + ' Spreadsheet.');
}
/** Mulai putaran rapikan baru (semua Sheet akan ditulis ulang oleh rapikanSemuaSheet). */
function mulaiRapikanSemuaSheet() { PropertiesService.getScriptProperties().setProperty('SGRAPI_VERSI', String(Date.now())); rapikanSemuaSheet(); }
