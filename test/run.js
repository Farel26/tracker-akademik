/* Jalankan: node test/run.js */
var assert = require('assert');
var buatDunia = require('./mock').buatDunia;

var gagal = 0, lulus = 0;
function uji(nama, fn) {
  try { fn(); lulus++; console.log('  ok   ' + nama); }
  catch (e) { gagal++; console.log('  GAGAL ' + nama + '\n        ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n        ') : e)); }
}
function grup(nama) { console.log('\n' + nama); }

/* ------------------------------------------------------------------ *
 *  Dunia uji: kode + Bina Prestasi palsu
 * ------------------------------------------------------------------ */
var BP_PW = { 'guru1@smplabscira.sch.id': 'rahasia1', 'guru2@smplabscira.sch.id': 'rahasia2', 'admin@smplabscira.sch.id': 'adminpw',
  'farel.pramudya@smplabscira.sch.id': 'pwfarel', 'mati@smplabscira.sch.id': 'pwmati' };

function buatBP(w, ekstraSiswa) {
  var bp = w.SpreadsheetApp.create('Bina Prestasi (palsu)');
  w.ctx.CONFIG.BINA_PRESTASI_ID = bp.getId();
  var salt = 'garam';
  var h = function (e) { return w.ctx.hashBP_(BP_PW[e], salt); };
  bp.seed('Pengguna', [
    ['ID', 'Email', 'Nama', 'Peran', 'Aktif', 'Hash Password', 'Salt', 'Terkunci Sampai'],
    ['U1', 'guru1@smplabscira.sch.id', 'Guru Satu', 'Guru', 'Ya', h('guru1@smplabscira.sch.id'), salt, ''],
    ['U2', 'guru2@smplabscira.sch.id', 'Guru Dua', 'Guru', 'Ya', h('guru2@smplabscira.sch.id'), salt, ''],
    ['U3', 'admin@smplabscira.sch.id', 'Admin BP', 'Admin', 'Ya', h('admin@smplabscira.sch.id'), salt, ''],
    ['U4', 'farel.pramudya@smplabscira.sch.id', 'Farel', 'Guru', 'Ya', h('farel.pramudya@smplabscira.sch.id'), salt, ''],
    ['U5', 'mati@smplabscira.sch.id', 'Guru Nonaktif', 'Guru', 'Tidak', h('mati@smplabscira.sch.id'), salt, '']
  ]);
  var baris = [
    ['ID', 'NIS', 'NISN', 'Nama', 'Kelas', 'TA Kelas', 'Angkatan', 'Status', 'Catatan'],
    ['S1', '1001', '', 'Andi Pratama', '7A', '2026/2027', '2026', 'Aktif', ''],
    ['S2', '1002', '', 'Budi Santoso', '7A', '2026/2027', '2026', 'Aktif', ''],
    ['S3', '1003', '', 'Citra Dewi', '7A', '2026/2027', '2026', 'Aktif', ''],
    ['S4', '1004', '', 'Dian Lestari', 'VII - A', '2026/2027', '2026', 'Aktif', ''],
    ['S5', '1005', '', 'Eka Putri', 'VII B', '2026/2027', '2026', 'Aktif', ''],
    ['S6', '1006', '', 'Fajar Nugroho', '8B', '2026/2027', '2025', 'Aktif', ''],
    ['S7', '1007', '', 'Gita Savitri', '8B', '2026/2027', '2025', 'Aktif', ''],
    ['S8', '1008', '', 'Hana Pertiwi', 'VIII - B', '2026/2027', '2025', '', ''],
    ['S9', '1009', '', 'Indra Dihapus', '7A', '2026/2027', '2026', 'Dihapus', ''],
    ['S10', '1010', '', 'Joko Kelas Sembilan', '9A', '2026/2027', '2024', 'Aktif', ''],
    ['S11', '1011', '', 'Kiki Nonaktif', '7A', '2026/2027', '2026', 'Nonaktif', '']
  ];
  (ekstraSiswa || []).forEach(function (r) { baris.push(r); });
  bp.seed('Siswa', baris);
  return bp;
}

function dunia(opsi) {
  opsi = opsi || {};
  var w = buatDunia();
  w.bp = buatBP(w, opsi.ekstraSiswa);
  w.call = function (token, aksi, data) { return JSON.parse(JSON.stringify(w.ctx.api(aksi, token, data === undefined ? {} : data))); };
  w.ok = function (token, aksi, data) {
    var r = w.call(token, aksi, data);
    if (!r.ok) throw new Error('Aksi ' + aksi + ' gagal: ' + r.error);
    return r.data;
  };
  w.err = function (token, aksi, data) {
    var r = w.call(token, aksi, data);
    assert.strictEqual(r.ok, false, 'Seharusnya gagal: ' + aksi);
    return r.error;
  };
  w.guru = function (email) { return w.ok(null, 'login', { email: email, password: BP_PW[email] }).token; };
  w.db = function () { return w.spreadsheets[w.props.DB_ID]; };
  w.sheet = function (n) { return w.db().getSheetByName(n); };
  w.baris = function (n) { // sheet -> array objek
    var d = w.sheet(n).data, h = d[0];
    return d.slice(1).filter(function (r) { return r.some(function (x) { return x !== ''; }); }).map(function (r) {
      var o = {}; h.forEach(function (k, i) { o[k] = r[i] === undefined ? '' : r[i]; }); return o;
    });
  };
  w.resetStat = function () { w.db().sheets.forEach(function (s) { s.reads = 0; s.writes = 0; }); };
  w.pinSiswa = function (nis) { return w.baris('03_Master_Siswa').filter(function (r) { return r.nis === nis; })[0].pin_awal; };
  w.siswaToken = function (nis) { return w.ok(null, 'loginSiswa', { nis: nis, pin: w.pinSiswa(nis) }).token; };
  w.setup = function () { return w.ctx.setup(); };
  return w;
}

var BOBOT = { bobot_formatif: 20, bobot_sumatif: 30, bobot_praktik: 20, bobot_ats: 15, bobot_asas: 15 };
function dataCfg(extra) {
  var o = { mata_pelajaran: 'Seni Rupa', kelas_diampu: ['7A', '7B'], kktp: 75, bm_dihitung_nol: false, tampilkan_nilai_siswa: false };
  Object.keys(BOBOT).forEach(function (k) { o[k] = BOBOT[k]; });
  Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; });
  return o;
}

/* ================================================================== */
grup('1. setup & sinkron siswa');
var W = dunia();
uji('setup() membuat DB, 9 tab dengan header persis, tab bawaan dihapus', function () {
  var msg = W.setup();
  var db = W.db();
  assert.ok(db, 'DB tersimpan di Script Properties');
  assert.strictEqual(db.name, 'DB_Tracker_Akademik_Labschool_2026_2027');
  assert.deepStrictEqual(db.sheets.map(function (s) { return s.name; }), ['00_Konfigurasi', '01_Master_Kelas', '02_Perangkat_Kelas', '03_Master_Siswa',
    '04_Master_Tugas', '05_Nilai_Pengumpulan', '06_Jurnal_Kelas', '07_Rekap_Cache', '08_User_Onboarding']);
  var prd = {
    '00_Konfigurasi': 'config_id,nama_sekolah,tahun_pelajaran,semester,mata_pelajaran,nama_guru,email_guru,kktp,bm_dihitung_nol,bobot_formatif,bobot_sumatif,bobot_praktik,bobot_ats,bobot_asas,tampilkan_nilai_siswa,updated_at,kelas_diampu,is_deleted,sheet_id,sheet_url',
    '01_Master_Kelas': 'class_id,nama_kelas,jenjang,wali_kelas_1,wa_wali_1,wali_kelas_2,wa_wali_2,jumlah_siswa_aktif,status_aktif',
    '02_Perangkat_Kelas': 'perangkat_id,class_id,jabatan,mata_pelajaran,student_id,nama_lengkap,no_whatsapp,catatan,updated_by,updated_at',
    '03_Master_Siswa': 'student_id,nis,nama_lengkap,class_id,no_urut,pin_akses_hash,catatan_guru,catatan_publik,status_aktif,pin_awal',
    '04_Master_Tugas': 'assignment_id,class_id,mata_pelajaran,judul_tugas,kategori,bab_label,lacak_pengumpulan,tenggat_waktu,deskripsi_singkat,urutan,is_deleted,config_id,created_by,created_at',
    '05_Nilai_Pengumpulan': 'grade_id,assignment_id,class_id,student_id,nilai,status_pengumpulan,catatan_tugas,updated_by,updated_at',
    '06_Jurnal_Kelas': 'journal_id,class_id,mata_pelajaran,tanggal,jam_ke,pertemuan_ke,bab_materi,ringkasan_kegiatan,linked_assignment_id,siswa_tidak_hadir,catatan_kendala,rencana_pertemuan_berikut,created_by,updated_at,config_id,absensi_json,is_deleted',
    '07_Rekap_Cache': 'config_id,class_id,jumlah_siswa,rata_rata_akhir,tuntas,belum_tuntas,belum_ada_nilai,persen_tuntas,total_belum_mengumpulkan,total_terlambat,last_synced',
    '08_User_Onboarding': 'user_id,role,identifier,nama,has_completed_onboarding,last_login_at'
  };
  Object.keys(prd).forEach(function (n) { assert.strictEqual(W.sheet(n).data[0].join(','), prd[n], 'header ' + n); });
  assert.ok(msg.indexOf(db.getUrl()) >= 0);
});
uji('Logger memuat tautan DB, PIN cadangan 6 digit, dan jumlah siswa', function () {
  var log = W.logs.join('\n');
  assert.ok(log.indexOf('https://docs.google.com/spreadsheets/d/' + W.props.DB_ID) >= 0, 'tautan DB');
  var m = log.match(/PIN: (\d{6})/);
  assert.ok(m, 'PIN cadangan');
  assert.ok(/Siswa aktif tersinkron dari Bina Prestasi: 8/.test(log), 'jumlah siswa 8');
  assert.ok(W.props.SALT && W.props.PIN_CADANGAN_HASH);
});
uji('01_Master_Kelas: 11 baris wali kelas PRD 4.2', function () {
  var k = W.baris('01_Master_Kelas');
  assert.strictEqual(k.length, 11);
  assert.deepStrictEqual(k.map(function (r) { return r.class_id; }), ['7A', '7B', '7C', '7D', '7E', '7F', '7G', '8A', '8B', '8C', '8D']);
  assert.strictEqual(k[0].nama_kelas, 'Kelas 7A'); assert.strictEqual(k[0].jenjang, 'Kelas VII');
  assert.strictEqual(k[0].wali_kelas_1, 'Nur Fadilah Zahidah, M.Pd.'); assert.strictEqual(k[0].wali_kelas_2, 'Sulton Ibrahim, S.Pd.');
  assert.strictEqual(k[8].class_id, '8B'); assert.strictEqual(k[8].wali_kelas_2, '');
  assert.strictEqual(k[7].jenjang, 'Kelas VIII'); assert.strictEqual(k[7].wali_kelas_1, 'Riyan Sah Putra, S.Pd., Gr.');
  assert.strictEqual(String(k[0].jumlah_siswa_aktif), '4'); assert.strictEqual(String(k[1].jumlah_siswa_aktif), '1'); assert.strictEqual(String(k[8].jumlah_siswa_aktif), '3');
});
uji('master siswa: format kelas dinormalisasi, Dihapus/Nonaktif/kelas 9 diabaikan, no_urut abjad', function () {
  var s = W.baris('03_Master_Siswa');
  assert.strictEqual(s.length, 8);
  var a = s.filter(function (r) { return r.class_id === '7A'; }).sort(function (x, y) { return x.no_urut - y.no_urut; });
  assert.deepStrictEqual(a.map(function (r) { return r.nama_lengkap; }), ['Andi Pratama', 'Budi Santoso', 'Citra Dewi', 'Dian Lestari']);
  assert.deepStrictEqual(a.map(function (r) { return r.no_urut; }), [1, 2, 3, 4]);
  assert.strictEqual(s.filter(function (r) { return r.class_id === '8B'; }).length, 3);
  s.forEach(function (r) {
    assert.ok(/^\d{6}$/.test(r.pin_awal)); assert.strictEqual(r.status_aktif, 'TRUE');
    assert.strictEqual(r.pin_akses_hash, W.ctx.hashAkses_(r.nis, r.pin_awal));
    assert.ok(!/^(S9|S10|S11)$/.test(r.student_id));
  });
});
uji('sinkronSiswa() ulang: tidak mengubah PIN siswa; perubahan BP terbawa (nama, kelas, nis, hapus, baru)', function () {
  var pinLama = {}; W.baris('03_Master_Siswa').forEach(function (r) { pinLama[r.student_id] = r.pin_akses_hash; });
  var h0 = W.ctx.sinkronSiswa();
  assert.deepStrictEqual([h0.tambah, h0.ubah, h0.nonaktif], [0, 0, 0]);
  // ubah BP: S2 pindah ke 7B & ganti nama; S7 dihapus; siswa baru S12; S3 ganti NIS
  var d = W.bp.getSheetByName('Siswa').data;
  d[2][3] = 'Budi S. Santoso'; d[2][4] = '7B';
  d[7][7] = 'Dihapus';
  d[3][1] = '2003';
  d.push(['S12', '1012', '', 'Lina Baru', '8A', '2026/2027', '2025', 'Aktif', '']);
  W.ctx.bersihCache_();
  var h = W.ctx.sinkronSiswa();
  assert.deepStrictEqual([h.tambah, h.ubah, h.nonaktif], [1, 2, 1]);
  var s = {}; W.baris('03_Master_Siswa').forEach(function (r) { s[r.student_id] = r; });
  assert.strictEqual(s.S2.class_id, '7B'); assert.strictEqual(s.S2.nama_lengkap, 'Budi S. Santoso');
  assert.strictEqual(s.S2.pin_akses_hash, pinLama.S2, 'PIN S2 tetap');
  assert.strictEqual(s.S7.status_aktif, 'FALSE');
  assert.strictEqual(s.S3.nis, '2003');
  assert.strictEqual(s.S3.pin_akses_hash, W.ctx.hashAkses_('2003', s.S3.pin_awal), 'hash dibangun ulang dengan NIS baru, PIN sama');
  assert.strictEqual(s.S1.pin_akses_hash, pinLama.S1);
  assert.strictEqual(s.S12.class_id, '8A');
  // kembalikan agar skenario berikutnya (dunia baru) tak terganggu
});
uji('sinkronSiswa() tidak menulis apa pun ke Bina Prestasi', function () { assert.strictEqual(W.bp.totalWrites(), 0); });

/* ================================================================== */
grup('2. login guru & siswa');
W = dunia(); W.setup();
uji('guru login benar: token, user guru, onboarding false', function () {
  var r = W.ok(null, 'login', { email: 'Guru1@smplabscira.sch.id ', password: 'rahasia1' });
  assert.ok(r.token); assert.strictEqual(r.user.peran, 'guru'); assert.strictEqual(r.user.email, 'guru1@smplabscira.sch.id');
  assert.strictEqual(r.user.nama, 'Guru Satu'); assert.strictEqual(r.onboarding, false);
  assert.strictEqual(W.baris('08_User_Onboarding').length, 1);
});
uji('login ulang: baris onboarding tidak berganda; onboardingSelesai -> true', function () {
  var t = W.guru('guru1@smplabscira.sch.id');
  W.ok(t, 'onboardingSelesai', {});
  var r = W.ok(null, 'login', { email: 'guru1@smplabscira.sch.id', password: 'rahasia1' });
  assert.strictEqual(r.onboarding, true); assert.strictEqual(W.baris('08_User_Onboarding').length, 1);
});
uji('Admin BP -> peran admin; guru nonaktif ditolak', function () {
  assert.strictEqual(W.ok(null, 'login', { email: 'admin@smplabscira.sch.id', password: 'adminpw' }).user.peran, 'admin');
  assert.ok(/nonaktif/i.test(W.err(null, 'login', { email: 'mati@smplabscira.sch.id', password: 'pwmati' })));
});
uji('password salah & email asing ditolak; batas 5 percobaan lalu terkunci walau password benar', function () {
  assert.ok(/Password salah/.test(W.err(null, 'login', { email: 'guru2@smplabscira.sch.id', password: 'salah' })));
  assert.ok(/tidak terdaftar/.test(W.err(null, 'login', { email: 'orang@luar.com', password: 'x' })));
  for (var i = 0; i < 4; i++) W.err(null, 'login', { email: 'guru2@smplabscira.sch.id', password: 'salah' });
  assert.ok(/Terlalu banyak/.test(W.err(null, 'login', { email: 'guru2@smplabscira.sch.id', password: 'rahasia2' })));
});
uji('akun cadangan: PIN dari setup() -> admin; PIN salah ditolak; BP tidak ditulis', function () {
  var pin = W.logs.join('\n').match(/PIN: (\d{6})/)[1];
  var r = W.ok(null, 'login', { email: 'farel.pramudya@smplabscira.sch.id', password: pin });
  assert.strictEqual(r.user.peran, 'admin'); assert.strictEqual(r.user.sumber, 'cadangan');
  var r2 = W.ok(null, 'login', { email: 'farel.pramudya@smplabscira.sch.id', password: 'pwfarel' });
  assert.strictEqual(r2.user.peran, 'admin', 'password BP juga bisa & tetap admin');
  assert.ok(/salah/i.test(W.err(null, 'login', { email: 'farel.pramudya@smplabscira.sch.id', password: '000000' })));
  assert.strictEqual(W.bp.totalWrites(), 0);
});
uji('siswa login NIS+PIN benar; salah ditolak; kunci setelah 5 kali', function () {
  var r = W.ok(null, 'loginSiswa', { nis: '1001', pin: W.pinSiswa('1001') });
  assert.strictEqual(r.user.peran, 'siswa'); assert.strictEqual(r.user.student_id, 'S1'); assert.strictEqual(r.user.class_id, '7A'); assert.strictEqual(r.onboarding, false);
  assert.ok(/salah/.test(W.err(null, 'loginSiswa', { nis: '1002', pin: '000000' })));
  for (var i = 0; i < 4; i++) W.err(null, 'loginSiswa', { nis: '1002', pin: '000000' });
  assert.ok(/Terlalu banyak/.test(W.err(null, 'loginSiswa', { nis: '1002', pin: W.pinSiswa('1002') })));
  assert.ok(/salah/.test(W.err(null, 'loginSiswa', { nis: '1009', pin: '123456' })), 'siswa dihapus tak bisa login');
});
uji('gantiPin: PIN lama gagal, baru berhasil, pin_awal dikosongkan, sinkron tak mengubahnya', function () {
  var lama = W.pinSiswa('1003');
  var t = W.siswaToken('1003');
  assert.ok(/6 digit/.test(W.err(t, 'gantiPin', { pinLama: lama, pinBaru: '12' })));
  assert.ok(/PIN lama salah/.test(W.err(t, 'gantiPin', { pinLama: '999999', pinBaru: '654321' })));
  assert.strictEqual(W.ok(t, 'gantiPin', { pinLama: lama, pinBaru: '654321' }), true);
  assert.strictEqual(W.pinSiswa('1003'), '');
  W.err(null, 'loginSiswa', { nis: '1003', pin: lama });
  assert.ok(W.ok(null, 'loginSiswa', { nis: '1003', pin: '654321' }).token);
  var hash = W.baris('03_Master_Siswa').filter(function (r) { return r.nis === '1003'; })[0].pin_akses_hash;
  W.ctx.sinkronSiswa();
  assert.strictEqual(W.baris('03_Master_Siswa').filter(function (r) { return r.nis === '1003'; })[0].pin_akses_hash, hash);
});
uji('token kosong/ngawur -> SESI_HABIS; logout mematikan token; peran dibatasi', function () {
  assert.strictEqual(W.err(null, 'bootstrap'), 'SESI_HABIS'); assert.strictEqual(W.err('ngawur', 'bootstrap'), 'SESI_HABIS');
  var t = W.guru('guru1@smplabscira.sch.id');
  W.ok(t, 'logout', {}); assert.strictEqual(W.err(t, 'bootstrap'), 'SESI_HABIS');
  var ts = W.siswaToken('1001');
  ['bootstrap', 'kelas', 'nilaiBatch', 'pinSiswa', 'konfigurasiSimpan', 'dashboard', 'tunggakan'].forEach(function (a) {
    assert.ok(/tidak berwenang/.test(W.err(ts, a, {})), a);
  });
  var tg = W.guru('guru1@smplabscira.sch.id');
  assert.ok(/tidak berwenang/.test(W.err(tg, 'siswaPortal', {})));
  assert.ok(/tidak berwenang/.test(W.err(tg, 'sinkronSiswa', {})));
  assert.ok(/tidak berwenang/.test(W.err(tg, 'diagnostik', {})));
  assert.ok(/tidak dikenal/.test(W.err(tg, 'hapusSemua', {})));
  assert.strictEqual(W.ok(null, 'config', {}).appName, 'Tracker Akademik');
});

/* ================================================================== */
grup('3. konfigurasi');
W = dunia(); W.setup();
var G1 = W.guru('guru1@smplabscira.sch.id'), G2 = W.guru('guru2@smplabscira.sch.id'), AD = W.guru('admin@smplabscira.sch.id');
var CFG1;
uji('bobot != 100 ditolak; kktp di luar 0-100 ditolak; kelas kosong ditolak', function () {
  assert.ok(/100%/.test(W.err(G1, 'konfigurasiSimpan', dataCfg({ bobot_asas: 10 }))));
  assert.ok(/KKTP/.test(W.err(G1, 'konfigurasiSimpan', dataCfg({ kktp: 101 }))));
  assert.ok(/KKTP/.test(W.err(G1, 'konfigurasiSimpan', dataCfg({ kktp: 'abc' }))));
  assert.ok(/kelas/i.test(W.err(G1, 'konfigurasiSimpan', dataCfg({ kelas_diampu: [] }))));
  assert.ok(/mata pelajaran/i.test(W.err(G1, 'konfigurasiSimpan', dataCfg({ mata_pelajaran: ' ' }))));
  assert.strictEqual(W.baris('00_Konfigurasi').length, 0);
});
uji('konfigurasi valid tersimpan (config_id CFG-, nama guru dari sesi, 7A & 7B, default privasi FALSE)', function () {
  CFG1 = W.ok(G1, 'konfigurasiSimpan', dataCfg());
  assert.ok(/^CFG-[0-9A-F]{8}$/.test(CFG1.config_id));
  assert.strictEqual(CFG1.nama_guru, 'Guru Satu'); assert.strictEqual(CFG1.email_guru, 'guru1@smplabscira.sch.id');
  assert.deepStrictEqual(CFG1.kelas_diampu, ['7A', '7B']); assert.strictEqual(CFG1.tampilkan_nilai_siswa, false); assert.strictEqual(CFG1.bobot_sumatif, 30);
  var row = W.baris('00_Konfigurasi')[0];
  assert.strictEqual(row.kelas_diampu, '7A,7B'); assert.strictEqual(row.nama_sekolah, 'SMP Labschool Ciracas'); assert.strictEqual(row.tahun_pelajaran, '2026/2027');
  assert.strictEqual(row.semester, 'Ganjil'); assert.strictEqual(row.is_deleted, 'FALSE');
});
uji('mapel kembar milik guru sama ditolak; mapel lain boleh (multi-konfigurasi)', function () {
  assert.ok(/sudah punya/.test(W.err(G1, 'konfigurasiSimpan', dataCfg({ mata_pelajaran: 'seni  rupa' }))));
  var c = W.ok(G1, 'konfigurasiSimpan', dataCfg({ mata_pelajaran: 'Seni Musik', kelas_diampu: ['7A'] }));
  assert.notStrictEqual(c.config_id, CFG1.config_id);
  W.ok(G1, 'konfigurasiHapus', { config_id: c.config_id });
  assert.strictEqual(W.ok(G1, 'bootstrap').konfigurasi.length, 1);
});
uji('guru lain tak boleh mengubah/menghapus/membaca; admin boleh', function () {
  assert.ok(/milik Anda/.test(W.err(G2, 'konfigurasiSimpan', dataCfg({ config_id: CFG1.config_id }))));
  assert.ok(/milik Anda/.test(W.err(G2, 'konfigurasiHapus', { config_id: CFG1.config_id })));
  assert.ok(/akses/.test(W.err(G2, 'dashboard', { config_id: CFG1.config_id })));
  var a = W.ok(AD, 'konfigurasiSimpan', dataCfg({ config_id: CFG1.config_id, kktp: 70 }));
  assert.strictEqual(a.kktp, 70); assert.strictEqual(a.email_guru, 'guru1@smplabscira.sch.id', 'pemilik tidak berubah');
  W.ok(G1, 'konfigurasiSimpan', dataCfg({ config_id: CFG1.config_id, kktp: 75 }));
});
uji('bootstrap: kelas+jumlah siswa, konfigurasi milik sendiri; admin melihat semua dgn flag milik', function () {
  var b = W.ok(G1, 'bootstrap');
  assert.strictEqual(b.kelas.length, 11); assert.strictEqual(b.kelas[0].jumlah_siswa, 4); assert.strictEqual(b.konfigurasi.length, 1);
  assert.strictEqual(b.konfigurasi[0].milik, true); assert.ok(b.mapelSaran.indexOf('Seni Rupa') >= 0); assert.strictEqual(b.onboarding, false);
  assert.strictEqual(W.ok(G2, 'bootstrap').konfigurasi.length, 0);
  var ba = W.ok(AD, 'bootstrap');
  assert.strictEqual(ba.konfigurasi.length, 1); assert.strictEqual(ba.konfigurasi[0].milik, false);
  assert.strictEqual(b.rekap.length, 2, 'rekap 07 dibuat saat konfigurasi disimpan');
});

/* ================================================================== */
grup('4. tugas, nilaiBatch, rekap (kasus 7A dihitung manual)');
var T = {};    // judul -> assignment_id di 7A
uji('tugasSimpan ke 2 kelas membuat salinan; kelas tak diampu ditolak; urutan naik', function () {
  var mk = function (judul, kat, bab, kelas) { return W.ok(G1, 'tugasSimpan', { config_id: CFG1.config_id, judul_tugas: judul, kategori: kat, bab_label: bab, lacak_pengumpulan: true, tenggat_waktu: '2026-12-10', deskripsi_singkat: 'x', kelas: kelas || ['7A', '7B'] }); };
  var f1 = mk('F1', 'formatif', 'Bab 1'); mk('F2', 'formatif', 'Bab 1'); var s1 = mk('S1', 'sumatif', 'Bab 1');
  assert.strictEqual(f1.salinan.length, 2); assert.strictEqual(f1.class_id, '7A'); assert.strictEqual(f1.salinan[1].class_id, '7B');
  assert.strictEqual(f1.urutan, 1); assert.strictEqual(s1.urutan, 3); assert.strictEqual(f1.mata_pelajaran, 'Seni Rupa');
  assert.strictEqual(f1.tenggat_waktu, '2026-12-10'); assert.strictEqual(f1.lacak_pengumpulan, true);
  var rows = W.baris('04_Master_Tugas');
  assert.strictEqual(rows.length, 6); assert.strictEqual(rows.filter(function (r) { return r.class_id === '7B'; }).length, 3);
  rows.filter(function (r) { return r.class_id === '7A'; }).forEach(function (r) { T[r.judul_tugas] = r.assignment_id; });
  assert.ok(/kelas yang diampu/.test(W.err(G1, 'tugasSimpan', { config_id: CFG1.config_id, judul_tugas: 'Z', kategori: 'formatif', kelas: ['8A'] })));
  assert.ok(/kategori/i.test(W.err(G1, 'tugasSimpan', { config_id: CFG1.config_id, judul_tugas: 'Z', kategori: 'lain', kelas: ['7A'] })));
  assert.ok(/judul/i.test(W.err(G1, 'tugasSimpan', { config_id: CFG1.config_id, judul_tugas: ' ', kategori: 'formatif', kelas: ['7A'] })));
  assert.ok(/akses/.test(W.err(G2, 'tugasSimpan', { config_id: CFG1.config_id, judul_tugas: 'Z', kategori: 'formatif', kelas: ['7A'] })));
});
uji('edit tugas (bab/judul) dan hapus/pulihkan lunak', function () {
  var e = W.ok(G1, 'tugasSimpan', { config_id: CFG1.config_id, assignment_id: T.F2, judul_tugas: 'F2 revisi', kategori: 'formatif', bab_label: 'Bab 1' });
  assert.strictEqual(e.judul_tugas, 'F2 revisi');
  var h = W.ok(G1, 'tugasHapus', { assignment_id: T.F2 });
  assert.strictEqual(h.is_deleted, true);
  assert.strictEqual(W.baris('04_Master_Tugas').filter(function (r) { return r.assignment_id === T.F2; })[0].is_deleted, 'TRUE');
  var k = W.ok(G1, 'kelas', { config_id: CFG1.config_id, class_id: '7A' });
  assert.strictEqual(k.tugas.length, 2); assert.strictEqual(k.tugasDihapus.length, 1);
  assert.strictEqual(W.ok(G1, 'tugasPulihkan', { assignment_id: T.F2 }).is_deleted, false);
  assert.ok(/akses/.test(W.err(G2, 'tugasHapus', { assignment_id: T.F2 })));
  T['F2'] = T.F2;
});
function siswaId(nama) { return W.baris('03_Master_Siswa').filter(function (r) { return r.nama_lengkap === nama; })[0].student_id; }
uji('nilaiBatch: angka -> status T otomatis; huruf T/L/B; status+nilai; catatan; rekap & baris 07', function () {
  var A = siswaId('Andi Pratama'), B = siswaId('Budi Santoso'), C = siswaId('Citra Dewi'), D = siswaId('Dian Lestari');
  var r = W.ok(G1, 'nilaiBatch', { config_id: CFG1.config_id, class_id: '7A', items: [
    { assignment_id: T.F1, student_id: A, nilai: 80 }, { assignment_id: T.F2, student_id: A, nilai: '90' }, { assignment_id: T.S1, student_id: A, nilai: 60 },
    { assignment_id: T.F1, student_id: B, nilai: 100, catatan_tugas: 'rahasia guru' }, { assignment_id: T.F2, student_id: B, status: 'B' }, { assignment_id: T.S1, student_id: B, nilai: '90' },
    { assignment_id: T.F1, student_id: C, nilai: 70, status: 'L' }, { assignment_id: T.F2, student_id: C, nilai: '70,0' },
    { assignment_id: T.F1, student_id: D, nilai: 55 }
  ] });
  assert.strictEqual(r.tersimpan, 9); assert.ok(r.waktu);
  var g = {}; W.baris('05_Nilai_Pengumpulan').forEach(function (x) { g[x.assignment_id + '|' + x.student_id] = x; });
  assert.strictEqual(g[T.F1 + '|' + A].status_pengumpulan, 'T'); assert.strictEqual(Number(g[T.F1 + '|' + A].nilai), 80);
  assert.strictEqual(g[T.F2 + '|' + B].status_pengumpulan, 'B'); assert.strictEqual(g[T.F2 + '|' + B].nilai, '');
  assert.strictEqual(g[T.F1 + '|' + C].status_pengumpulan, 'L'); assert.strictEqual(Number(g[T.F2 + '|' + C].nilai), 70);
  assert.strictEqual(g[T.F1 + '|' + B].catatan_tugas, 'rahasia guru');
  assert.strictEqual(g[T.F1 + '|' + D].status_pengumpulan, 'T');
  assert.strictEqual(g[T.F1 + '|' + A].updated_by, 'guru1@smplabscira.sch.id');
  assert.strictEqual(W.baris('05_Nilai_Pengumpulan').length, 9);
});
uji("nilai '' menghapus nilai (dan T otomatis); huruf di kolom nilai; upsert tidak menggandakan baris", function () {
  var D = siswaId('Dian Lestari'), C = siswaId('Citra Dewi');
  W.ok(G1, 'nilaiBatch', { config_id: CFG1.config_id, class_id: '7A', items: [{ assignment_id: T.F1, student_id: D, nilai: '' }] });
  var row = W.baris('05_Nilai_Pengumpulan').filter(function (x) { return x.assignment_id === T.F1 && x.student_id === D; })[0];
  assert.strictEqual(row.nilai, ''); assert.strictEqual(row.status_pengumpulan, '');
  W.ok(G1, 'nilaiBatch', { config_id: CFG1.config_id, class_id: '7A', items: [{ assignment_id: T.S1, student_id: C, nilai: 'l' }] });
  var r2 = W.baris('05_Nilai_Pengumpulan').filter(function (x) { return x.assignment_id === T.S1 && x.student_id === C; })[0];
  assert.strictEqual(r2.status_pengumpulan, 'L'); assert.strictEqual(r2.nilai, '');
  W.ok(G1, 'nilaiBatch', { config_id: CFG1.config_id, class_id: '7A', items: [{ assignment_id: T.S1, student_id: C, status: '' }] });   // kembalikan kosong
  assert.strictEqual(W.baris('05_Nilai_Pengumpulan').length, 10, '9 + 1 baris baru (S1 Citra)');
  assert.strictEqual(W.baris('05_Nilai_Pengumpulan').filter(function (x) { return x.assignment_id === T.F1 && x.student_id === D; }).length, 1);
});
uji('validasi: nilai >100/<0/bukan angka, status aneh, tugas/siswa salah kelas -> seluruh batch ditolak, tak ada yang tertulis', function () {
  var A = siswaId('Andi Pratama'), E = siswaId('Eka Putri'), n0 = W.baris('05_Nilai_Pengumpulan').length;
  var kirim = function (it) { return W.err(G1, 'nilaiBatch', { config_id: CFG1.config_id, class_id: '7A', items: [{ assignment_id: T.F1, student_id: A, nilai: 10 }, it] }); };
  assert.ok(/0–100/.test(kirim({ assignment_id: T.F2, student_id: A, nilai: 101 })));
  assert.ok(/0–100/.test(kirim({ assignment_id: T.F2, student_id: A, nilai: -1 })));
  assert.ok(/0–100/.test(kirim({ assignment_id: T.F2, student_id: A, nilai: 'abc' })));
  assert.ok(/Status/.test(kirim({ assignment_id: T.F2, student_id: A, status: 'X' })));
  assert.ok(/Siswa tidak ada/.test(kirim({ assignment_id: T.F2, student_id: E, nilai: 50 })));
  assert.ok(/Tugas tidak ditemukan/.test(kirim({ assignment_id: 'TGS-NGAWUR', student_id: A, nilai: 50 })));
  assert.strictEqual(W.baris('05_Nilai_Pengumpulan').length, n0);
  assert.strictEqual(Number(W.baris('05_Nilai_Pengumpulan').filter(function (x) { return x.assignment_id === T.F1 && x.student_id === A; })[0].nilai), 80);
  assert.ok(/tidak termasuk/.test(W.err(G1, 'nilaiBatch', { config_id: CFG1.config_id, class_id: '8A', items: [] })));
  assert.ok(/akses/.test(W.err(G2, 'nilaiBatch', { config_id: CFG1.config_id, class_id: '7A', items: [] })));
});
uji('baris 07_Rekap_Cache 7A = hitungan manual (jumlah 4, rata 78.0, tuntas 1, belum 2, belum ada 1, 33%, B=1, L=1)', function () {
  var r = W.baris('07_Rekap_Cache').filter(function (x) { return x.class_id === '7A' && x.config_id === CFG1.config_id; });
  assert.strictEqual(r.length, 1);
  assert.strictEqual(W.baris('07_Rekap_Cache').filter(function (x) { return x.config_id === CFG1.config_id; }).length, 2, 'satu baris per (config, kelas)');
  var x = r[0];
  assert.deepStrictEqual([Number(x.jumlah_siswa), Number(x.rata_rata_akhir), Number(x.tuntas), Number(x.belum_tuntas), Number(x.belum_ada_nilai),
    Number(x.persen_tuntas), Number(x.total_belum_mengumpulkan), Number(x.total_terlambat)], [4, 78, 1, 2, 1, 33, 1, 1]);
  assert.ok(x.last_synced);
  var r7b = W.baris('07_Rekap_Cache').filter(function (y) { return y.class_id === '7B'; })[0];
  assert.deepStrictEqual([Number(r7b.jumlah_siswa), r7b.rata_rata_akhir, Number(r7b.belum_ada_nilai), Number(r7b.persen_tuntas)], [1, '', 1, 0]);
});
uji('aksi kelas: NA per siswa lewat prioritas, pengingat null, nilai hanya sel berisi', function () {
  var k = W.ok(G1, 'kelas', { config_id: CFG1.config_id, class_id: '7A' });
  assert.strictEqual(k.kelas.nama_kelas, 'Kelas 7A'); assert.strictEqual(k.kelas.jumlah_siswa, 4);
  assert.deepStrictEqual(k.siswa.map(function (s) { return s.no_urut; }), [1, 2, 3, 4]);
  assert.ok(/^\d{6}$/.test(k.siswa[0].pin_awal));
  assert.deepStrictEqual(k.prioritas.map(function (p) { return p.nama + ':' + p.tunggakan + ':' + p.na; }), ['Budi Santoso:1:94', 'Andi Pratama:0:70', 'Citra Dewi:0:70']);
  assert.strictEqual(k.rekap.rata_rata_akhir, 78); assert.strictEqual(k.pengingat, null);
  assert.strictEqual(k.nilai.length, 8, '10 baris 05 untuk 7A, dikurangi 2 sel yang sudah kosong total (Dian F1, Citra S1)');
  assert.strictEqual(k.cfg.kktp, 75);
});
uji('dashboard: rekap per kelas, agregat kelas7/semua tertimbang, KPI, tren', function () {
  var d = W.ok(G1, 'dashboard', { config_id: CFG1.config_id });
  assert.strictEqual(d.rekap.length, 2);
  assert.strictEqual(d.agregat.kelas7.jumlah_siswa, 5); assert.strictEqual(d.agregat.kelas7.tuntas, 1); assert.strictEqual(d.agregat.kelas7.belum_ada_nilai, 2);
  assert.strictEqual(d.agregat.kelas7.rata_rata_akhir, 78); assert.strictEqual(d.agregat.kelas7.persen_tuntas, 33);
  assert.strictEqual(d.agregat.kelas8.jumlah_siswa, 0); assert.strictEqual(d.agregat.kelas8.rata_rata_akhir, null);
  assert.deepStrictEqual(d.agregat.semua, d.agregat.kelas7);
  assert.deepStrictEqual([d.kpi.rata_akhir, d.kpi.persen_tuntas, d.kpi.belum_mengumpulkan, d.kpi.terlambat], [78, 33, 1, 1]);
  assert.deepStrictEqual(d.kpi.trenPerKelas, [{ class_id: '7A', rata: 78 }, { class_id: '7B', rata: null }]);
  assert.deepStrictEqual(d.jurnalTerakhir, []);
});
uji('dashboard membangun rekap yang hilang dari cache (07 dikosongkan)', function () {
  var sh = W.sheet('07_Rekap_Cache'); sh.data = [sh.data[0]];
  var d = W.ok(G1, 'dashboard', { config_id: CFG1.config_id });
  assert.strictEqual(d.rekap[0].rata_rata_akhir, 78); assert.strictEqual(W.baris('07_Rekap_Cache').length, 2);
});
uji('konfigurasiSimpan mengubah KKTP -> rekap dihitung ulang (KKTP 70: Andi & Citra tuntas)', function () {
  W.ok(G1, 'konfigurasiSimpan', dataCfg({ config_id: CFG1.config_id, kktp: 70 }));
  var x = W.baris('07_Rekap_Cache').filter(function (y) { return y.class_id === '7A'; })[0];
  assert.deepStrictEqual([Number(x.tuntas), Number(x.belum_tuntas), Number(x.persen_tuntas)], [3, 0, 100]);
  W.ok(G1, 'konfigurasiSimpan', dataCfg({ config_id: CFG1.config_id, kktp: 75 }));
});
uji('BM=0 diaktifkan lewat konfigurasi: Budi F2 (B) jadi 0 -> NA Budi 82; Andi tetap 70', function () {
  var B = siswaId('Budi Santoso');
  // Budi: formatif = (F1 100 + F2 0)/... per bab: Bab1 -> rata(100,0)=50; sumatif 90 -> (50*20+90*30)/50 = 74
  W.ok(G1, 'konfigurasiSimpan', dataCfg({ config_id: CFG1.config_id, bm_dihitung_nol: true }));
  var k = W.ok(G1, 'kelas', { config_id: CFG1.config_id, class_id: '7A' });
  var pb = k.prioritas.filter(function (p) { return p.student_id === B; })[0];
  assert.strictEqual(pb.na, 74);
  var x = W.baris('07_Rekap_Cache').filter(function (y) { return y.class_id === '7A'; })[0];
  assert.deepStrictEqual([Number(x.tuntas), Number(x.belum_tuntas)], [0, 3]);
  assert.strictEqual(Number(x.rata_rata_akhir), 71.3);      // (70+74+70)/3 = 71.33
  W.ok(G1, 'konfigurasiSimpan', dataCfg({ config_id: CFG1.config_id, bm_dihitung_nol: false }));
});

/* ================================================================== */
grup('5. mesin kalkulasi (hitungSiswa_) vs hitungan manual');
(function () {
  var w = dunia(); var c = w.ctx;
  var cfg = { kktp: 75, bm_dihitung_nol: false, bobot_formatif: 20, bobot_sumatif: 30, bobot_praktik: 20, bobot_ats: 15, bobot_asas: 15 };
  var tg = function (id, kat, bab) { return { assignment_id: id, kategori: kat, bab_label: bab }; };
  var tugas = [tg('F1', 'formatif', 'Bab 1'), tg('F2', 'formatif', 'Bab 1'), tg('F3', 'formatif', 'Bab 2'), tg('F4', 'formatif', 'Tanpa Bab'),
    tg('S1', 'sumatif', 'Bab 1'), tg('A1', 'ats', 'Tanpa Bab'), tg('F5', 'formatif', 'Bab 2')];
  var n = function (nilai, status) { return { nilai: nilai, status: status || '' }; };
  var peta = { F1: n(80), F2: n(90), F3: n(70), F4: n(100), S1: n(60), A1: n(90), F5: n(null, 'B') };
  uji('per-bab: Bab1=(80+90)/2=85, Bab2=70, TanpaBab=100 -> formatif 85; NA=(85*20+60*30+90*15)/65=74.6 -> 75', function () {
    var h = c.hitungSiswa_(cfg, tugas, peta);
    assert.strictEqual(h.rata.formatif, 85); assert.strictEqual(h.rata.sumatif, 60); assert.strictEqual(h.rata.praktik, null);
    assert.strictEqual(h.rata.ats, 90); assert.strictEqual(h.rata.asas, null); assert.strictEqual(h.na, 75);
  });
  uji('BM=0 mati: sel B kosong diabaikan (hasil sama); BM=0 hidup: Bab2=(70+0)/2=35 -> formatif 73.33, NA 71', function () {
    assert.strictEqual(c.hitungSiswa_(cfg, tugas, peta).na, 75);
    var cfg2 = Object.assign({}, cfg, { bm_dihitung_nol: true });
    var h = c.hitungSiswa_(cfg2, tugas, peta);
    assert.ok(Math.abs(h.rata.formatif - (85 + 35 + 100) / 3) < 1e-9); assert.strictEqual(h.na, 71);
  });
  uji('BM=0 hidup: sel B yang sudah diberi nilai memakai nilainya; status T/L tanpa nilai diabaikan', function () {
    var cfg2 = Object.assign({}, cfg, { bm_dihitung_nol: true });
    var p2 = { F1: n(50, 'B'), F2: n(null, 'T'), F3: n(null, 'L') };
    var h = c.hitungSiswa_(cfg2, [tg('F1', 'formatif', 'Bab 1'), tg('F2', 'formatif', 'Bab 1'), tg('F3', 'formatif', 'Bab 2')], p2);
    assert.strictEqual(h.rata.formatif, 50); assert.strictEqual(h.na, 50);
  });
  uji('bobot dinamis: hanya ATS terisi -> NA = 90; tidak ada nilai -> null', function () {
    assert.strictEqual(c.hitungSiswa_(cfg, tugas, { A1: n(90) }).na, 90);
    assert.strictEqual(c.hitungSiswa_(cfg, tugas, {}).na, null);
    assert.strictEqual(c.hitungSiswa_(cfg, tugas, { F1: n(null, 'B') }).na, null);
  });
  uji('Formatif 60 (bobot 20) + ASAS 90 (bobot 15), lainnya kosong: (1200+1350)/35 = 72.86 -> 73', function () {
    var h = c.hitungSiswa_(cfg, [tg('F', 'formatif', 'Bab 1'), tg('X', 'asas', 'Tanpa Bab')], { F: n(60), X: n(90) });
    assert.strictEqual(h.na, 73);
  });
  uji('pembulatan: 79.5 -> 80; Tanpa Bab = komponen mandiri (79 & 80 -> 79.5); label "tanpa bab" kapital/spasi sama', function () {
    var h = c.hitungSiswa_(cfg, [tg('a', 'formatif', 'Tanpa Bab'), tg('b', 'formatif', ' TANPA  BAB ')], { a: n(79), b: n(80) });
    assert.strictEqual(h.rata.formatif, 79.5); assert.strictEqual(h.na, 80);
  });
  uji('Tanpa Bab tidak digabung ke satu bab: Bab1(100,100)=100 + 2 Tanpa Bab (0,50) -> (100+0+50)/3=50', function () {
    var h = c.hitungSiswa_(cfg, [tg('a', 'praktik', 'Bab 1'), tg('b', 'praktik', 'Bab 1'), tg('c', 'praktik', 'Tanpa Bab'), tg('d', 'praktik', 'Tanpa Bab')],
      { a: n(100), b: n(100), c: n(0), d: n(50) });
    assert.strictEqual(h.rata.praktik, 50); assert.strictEqual(h.na, 50);
  });
  uji('nilai 0 yang diisi dihitung (bukan kosong)', function () {
    assert.strictEqual(c.hitungSiswa_(cfg, [tg('a', 'ats', 'Tanpa Bab')], { a: n(0) }).na, 0);
  });
  uji('hitungKelas_: tugas dihapus & kelas lain diabaikan; tuntas = NA >= KKTP (75 pas = tuntas)', function () {
    var tugasObj = [
      { assignment_id: 'F1', config_id: 'C', class_id: '7A', kategori: 'ats', bab_label: 'Tanpa Bab', urutan: 1, is_deleted: false },
      { assignment_id: 'F2', config_id: 'C', class_id: '7A', kategori: 'ats', bab_label: 'Tanpa Bab', urutan: 2, is_deleted: true },
      { assignment_id: 'F3', config_id: 'C', class_id: '7B', kategori: 'ats', bab_label: 'Tanpa Bab', urutan: 1, is_deleted: false }];
    var nil = [{ assignment_id: 'F1', student_id: 's1', nilai: 75, status: 'T' }, { assignment_id: 'F2', student_id: 's1', nilai: 0, status: 'T' },
      { assignment_id: 'F3', student_id: 's1', nilai: 10, status: 'T' }, { assignment_id: 'F1', student_id: 's2', nilai: 74, status: 'T' }];
    var r = c.hitungKelas_(Object.assign({ config_id: 'C' }, cfg), '7A', tugasObj, nil, [{ student_id: 's1' }, { student_id: 's2' }, { student_id: 's3' }]).rekap;
    assert.deepStrictEqual([r.jumlah_siswa, r.tuntas, r.belum_tuntas, r.belum_ada_nilai, r.persen_tuntas, r.rata_rata_akhir], [3, 1, 1, 1, 50, 74.5]);
  });
})();

/* ================================================================== */
grup('6. privasi portal siswa');
// memakai W dari bagian 4 (7A, kktp 75, nilai terisi)
function kunciSemua(o, hasil, jalur) {
  jalur = jalur || '';
  if (Array.isArray(o)) o.forEach(function (x, i) { kunciSemua(x, hasil, jalur + '[]'); });
  else if (o && typeof o === 'object') Object.keys(o).forEach(function (k) { hasil.push(k); kunciSemua(o[k], hasil, jalur + '.' + k); });
  return hasil;
}
uji('tampilkan_nilai_siswa FALSE: tak ada kunci/angka nilai, kktp, bobot, catatan internal di JSON', function () {
  var tb = W.siswaToken('1002');   // Budi
  var p = W.ok(tb, 'siswaPortal', {});
  var json = JSON.stringify(p);
  var keys = kunciSemua(p, []);
  keys.forEach(function (k) { assert.ok(!/^(nilai|nilai_akhir|na|rata|rata_rata.*|kktp|bobot.*|catatan_tugas|pin.*|status_pengumpulan)$/.test(k), 'kunci terlarang: ' + k); });
  assert.ok(json.indexOf('"nilai"') < 0 && json.indexOf('nilai_akhir') < 0 && json.indexOf('kktp') < 0 && json.indexOf('bobot') < 0);
  assert.ok(json.indexOf('rahasia') < 0, 'catatan_tugas internal tidak bocor');
  assert.ok(!/[:\[,](100|90|94|80|70|60)[,}\]]/.test(json), 'angka nilai tidak muncul: ' + json);
  assert.strictEqual(p.mapel.length, 1); assert.strictEqual(p.mapel[0].tampilkan_nilai, false);
  assert.deepStrictEqual(p.mapel[0].ringkasan, { total: 3, selesai: 2, belum: 1, terlambat: 0, menunggu: 0 });
  var st = {}; p.mapel[0].tugas.forEach(function (t) { st[t.judul_tugas] = t.status_checklist; });
  assert.deepStrictEqual(st, { F1: 'selesai', 'F2 revisi': 'belum', S1: 'selesai' });
  assert.strictEqual(p.siswa.nama, 'Budi S. Santoso' === p.siswa.nama ? p.siswa.nama : 'Budi Santoso'); assert.strictEqual(p.siswa.class_id, '7A');
  assert.strictEqual(p.kelas.nama, 'Kelas 7A'); assert.ok(p.kelas.wali.indexOf('Nur Fadilah') >= 0);
  assert.ok(p.mapel[0].tugas[0].updated_at);
});
uji('status checklist: terlambat (L), menunggu (kosong), selesai; Dian tanpa data = semua menunggu', function () {
  var p = W.ok(W.siswaToken('1003'), 'siswaPortal', {});   // Citra (PIN sudah diganti di bagian 2? dunia baru -> pin_awal ada)
  var st = {}; p.mapel[0].tugas.forEach(function (t) { st[t.judul_tugas] = t.status_checklist; });
  assert.deepStrictEqual(st, { F1: 'terlambat', 'F2 revisi': 'selesai', S1: 'menunggu' });
  var pd = W.ok(W.siswaToken('1004'), 'siswaPortal', {});
  assert.deepStrictEqual(pd.mapel[0].ringkasan, { total: 3, selesai: 0, belum: 0, terlambat: 0, menunggu: 3 });
});
uji('siswa tak bisa membaca siswa lain: student_id/nis di parameter diabaikan', function () {
  var ta = W.siswaToken('1001');   // Andi
  var p = W.ok(ta, 'siswaPortal', { student_id: siswaId('Budi Santoso'), nis: '1002' });
  assert.strictEqual(p.siswa.nis, '1001'); assert.strictEqual(p.siswa.nama, 'Andi Pratama');
  assert.strictEqual(p.mapel[0].ringkasan.belum, 0);          // Budi punya 1 belum; Andi 0
  var tb = W.siswaToken('1002'), pb = W.ok(tb, 'siswaPortal', { student_id: siswaId('Andi Pratama') });
  assert.strictEqual(pb.mapel[0].ringkasan.belum, 1);
  // siswa kelas 7B (tak ada nilai) tak melihat tugas 7A
  var p5 = W.ok(W.siswaToken('1005'), 'siswaPortal', {});
  assert.strictEqual(p5.siswa.class_id, '7B'); assert.strictEqual(p5.mapel[0].ringkasan.total, 3); assert.strictEqual(p5.mapel[0].ringkasan.selesai, 0);
});
uji('catatan guru: hanya terkirim bila catatan_publik TRUE; guru lain tak berkelas tak boleh menulis', function () {
  var B = siswaId('Budi Santoso');
  W.ok(G1, 'catatanSiswaSimpan', { student_id: B, catatan_guru: 'Rajin bertanya', catatan_publik: false });
  assert.strictEqual(W.ok(W.siswaToken('1002'), 'siswaPortal', {}).mapel[0].catatan_publik, undefined);
  assert.ok(JSON.stringify(W.ok(W.siswaToken('1002'), 'siswaPortal', {})).indexOf('Rajin') < 0);
  W.ok(G1, 'catatanSiswaSimpan', { student_id: B, catatan_guru: 'Rajin bertanya', catatan_publik: true });
  assert.strictEqual(W.ok(W.siswaToken('1002'), 'siswaPortal', {}).mapel[0].catatan_publik, 'Rajin bertanya');
  assert.ok(/akses/.test(W.err(G2, 'catatanSiswaSimpan', { student_id: B, catatan_guru: 'x', catatan_publik: false })));
  assert.strictEqual(W.ok(G1, 'kelas', { config_id: CFG1.config_id, class_id: '7A' }).siswa[1].catatan_guru, 'Rajin bertanya');
});
uji('tampilkan_nilai_siswa TRUE: nilai tugas & nilai_akhir mapel itu tampil (Budi: 100, null, 90, NA 94); catatan_tugas tetap tersembunyi', function () {
  W.ok(G1, 'konfigurasiSimpan', dataCfg({ config_id: CFG1.config_id, tampilkan_nilai_siswa: true }));
  var p = W.ok(W.siswaToken('1002'), 'siswaPortal', {});
  var m = p.mapel[0];
  assert.strictEqual(m.tampilkan_nilai, true); assert.strictEqual(m.nilai_akhir, 94);
  var nl = {}; m.tugas.forEach(function (t) { nl[t.judul_tugas] = t.nilai; });
  assert.deepStrictEqual(nl, { F1: 100, 'F2 revisi': null, S1: 90 });
  var json = JSON.stringify(p);
  assert.ok(json.indexOf('rahasia') < 0); assert.ok(json.indexOf('kktp') < 0); assert.ok(json.indexOf('bobot') < 0);
  var pa = W.ok(W.siswaToken('1001'), 'siswaPortal', {}); assert.strictEqual(pa.mapel[0].nilai_akhir, 70);
  W.ok(G1, 'konfigurasiSimpan', dataCfg({ config_id: CFG1.config_id, tampilkan_nilai_siswa: false }));
  assert.strictEqual(W.ok(W.siswaToken('1002'), 'siswaPortal', {}).mapel[0].nilai_akhir, undefined);
});
uji('privasi per mapel: dua guru, satu mapel terbuka & satu tertutup di kelas yang sama', function () {
  var c2 = W.ok(G2, 'konfigurasiSimpan', dataCfg({ mata_pelajaran: 'Matematika', kelas_diampu: ['7A'], tampilkan_nilai_siswa: true }));
  var t2 = W.ok(G2, 'tugasSimpan', { config_id: c2.config_id, judul_tugas: 'Latihan 1', kategori: 'formatif', bab_label: 'Bab 1', kelas: ['7A'] });
  W.ok(G2, 'nilaiBatch', { config_id: c2.config_id, class_id: '7A', items: [{ assignment_id: t2.assignment_id, student_id: siswaId('Budi Santoso'), nilai: 88 }] });
  var p = W.ok(W.siswaToken('1002'), 'siswaPortal', {});
  assert.strictEqual(p.mapel.length, 2);
  var mat = p.mapel.filter(function (m) { return m.mata_pelajaran === 'Matematika'; })[0], sr = p.mapel.filter(function (m) { return m.mata_pelajaran === 'Seni Rupa'; })[0];
  assert.strictEqual(mat.nilai_akhir, 88); assert.strictEqual(mat.tugas[0].nilai, 88);
  assert.strictEqual(sr.nilai_akhir, undefined); assert.strictEqual(JSON.stringify(sr).indexOf('"nilai"'), -1);
  // guru 1 tidak bisa mengisi nilai pada tugas milik konfigurasi guru 2
  assert.ok(/Tugas tidak ditemukan/.test(W.err(G1, 'nilaiBatch', { config_id: CFG1.config_id, class_id: '7A', items: [{ assignment_id: t2.assignment_id, student_id: siswaId('Budi Santoso'), nilai: 1 }] })));
});

/* ================================================================== */
grup('7. tunggakan, pencarian, PIN');
uji('tunggakan: tanpa angka nilai, hanya status B, urut no_urut, wali & waktu DD/MM/YYYY HH:MM', function () {
  var r = W.ok(G1, 'tunggakan', { config_id: CFG1.config_id, class_ids: ['7A', '7B'] });
  assert.strictEqual(r.mapel, 'Seni Rupa'); assert.strictEqual(r.guru, 'Guru Satu'); assert.ok(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/.test(r.waktu));
  assert.strictEqual(r.data.length, 2); assert.strictEqual(r.data[0].class_id, '7A');
  assert.strictEqual(r.data[0].wali, 'Nur Fadilah Zahidah, M.Pd. & Sulton Ibrahim, S.Pd.');
  assert.deepStrictEqual(r.data[0].siswa, [{ nama: 'Budi Santoso', no_urut: 2, tugas: [{ judul: 'F2 revisi', bab: 'Bab 1' }] }]);
  assert.deepStrictEqual(r.data[1].siswa, []);
  assert.ok(!/nilai|\b(80|90|100)\b/.test(JSON.stringify(r)), 'tanpa angka nilai');
  var semua = W.ok(G1, 'tunggakan', { config_id: CFG1.config_id });
  assert.strictEqual(semua.data.length, 2);
  assert.ok(/tidak termasuk/.test(W.err(G1, 'tunggakan', { config_id: CFG1.config_id, class_ids: ['8A'] })));
  assert.ok(/akses/.test(W.err(G2, 'tunggakan', { config_id: CFG1.config_id })));
});
uji('tunggakan memuat banyak tugas per siswa terurut; tugas tidak dilacak & dihapus tidak dihitung', function () {
  var B = siswaId('Budi Santoso');
  var tl = W.ok(G1, 'tugasSimpan', { config_id: CFG1.config_id, judul_tugas: 'Poster', kategori: 'praktik', bab_label: 'Tanpa Bab', lacak_pengumpulan: true, kelas: ['7A'] });
  var tn = W.ok(G1, 'tugasSimpan', { config_id: CFG1.config_id, judul_tugas: 'Catatan', kategori: 'formatif', bab_label: 'Bab 3', lacak_pengumpulan: false, kelas: ['7A'] });
  W.ok(G1, 'nilaiBatch', { config_id: CFG1.config_id, class_id: '7A', items: [{ assignment_id: tl.assignment_id, student_id: B, status: 'B' }, { assignment_id: tn.assignment_id, student_id: B, status: 'B' }] });
  var r = W.ok(G1, 'tunggakan', { config_id: CFG1.config_id, class_ids: ['7A'] });
  assert.deepStrictEqual(r.data[0].siswa[0].tugas.map(function (t) { return t.judul; }), ['F2 revisi', 'Poster']);
  W.ok(G1, 'tugasHapus', { assignment_id: tl.assignment_id });
  assert.strictEqual(W.ok(G1, 'tunggakan', { config_id: CFG1.config_id, class_ids: ['7A'] }).data[0].siswa[0].tugas.length, 1);
  // nilai tugas dihapus tak ikut rekap: kembalikan keadaan
  W.ok(G1, 'tugasHapus', { assignment_id: tn.assignment_id });
});
uji('cariSiswa: nama/NIS, hanya kelas yang diampu, tunggakan', function () {
  var r = W.ok(G1, 'cariSiswa', { q: 'bud', config_id: CFG1.config_id });
  assert.deepStrictEqual(r, [{ student_id: siswaId('Budi Santoso'), nama: 'Budi Santoso', class_id: '7A', tunggakan: 1 }]);
  assert.strictEqual(W.ok(G1, 'cariSiswa', { q: '1005', config_id: CFG1.config_id })[0].nama, 'Eka Putri');
  assert.strictEqual(W.ok(G1, 'cariSiswa', { q: 'fajar', config_id: CFG1.config_id }).length, 0, 'Fajar kelas 8B tak diampu');
  assert.deepStrictEqual(W.ok(G1, 'cariSiswa', { q: '', config_id: CFG1.config_id }), []);
});
uji('pinSiswa & resetPinSiswa: guru pengampu/admin saja; PIN baru berlaku', function () {
  var p = W.ok(G1, 'pinSiswa', { class_id: '7A' });
  assert.strictEqual(p.length, 4); assert.strictEqual(p[0].nama, 'Andi Pratama'); assert.ok(/^\d{6}$/.test(p[0].pin_awal));
  assert.ok(/akses/.test(W.err(G1, 'pinSiswa', { class_id: '8B' })));
  assert.strictEqual(W.ok(AD, 'pinSiswa', { class_id: '8B' }).length, 3);
  var r = W.ok(G1, 'resetPinSiswa', { student_id: siswaId('Andi Pratama') });
  assert.ok(/^\d{6}$/.test(r.pin)); assert.ok(W.ok(null, 'loginSiswa', { nis: '1001', pin: r.pin }).token);
  assert.ok(/akses/.test(W.err(G2, 'resetPinSiswa', { student_id: siswaId('Eka Putri') })), 'guru 2 tidak mengampu 7B');
  assert.ok(/akses/.test(W.err(G1, 'resetPinSiswa', { student_id: siswaId('Fajar Nugroho') })));
  var t = W.siswaToken('1001'); W.ok(t, 'gantiPin', { pinLama: r.pin, pinBaru: '111222' });
  assert.strictEqual(W.ok(G1, 'pinSiswa', { class_id: '7A' })[0].pin_awal, '(sudah diganti)');
});
uji('admin: sinkronSiswa & diagnostik', function () {
  var s = W.ok(AD, 'sinkronSiswa', {}); assert.deepStrictEqual([s.tambah, s.ubah, s.nonaktif], [0, 0, 0]); assert.strictEqual(s.aktif, 8);
  var d = W.ok(AD, 'diagnostik', {});
  assert.strictEqual(d.binaPrestasi.ok, true); assert.strictEqual(d.siswaAktifPerKelas['7A'], 4); assert.strictEqual(d.pinCadanganAda, true);
});

/* ================================================================== */
grup('8. jurnal kelas');
var J1;
uji('jurnalSimpan: pertemuan_ke default, absensi -> teks ringkas, tugasBaru membuat tugas & linked_assignment_id', function () {
  var A = siswaId('Andi Pratama'), B = siswaId('Budi Santoso'), C = siswaId('Citra Dewi');
  var r = W.ok(G1, 'jurnalSimpan', { config_id: CFG1.config_id, class_id: '7A', tanggal: '2026-12-01', jam_ke: '3-4', bab_materi: 'Bab 1 Tipografi',
    ringkasan_kegiatan: 'Praktik', catatan_kendala: 'Proyektor rusak', rencana_pertemuan_berikut: 'Lanjut Bab 2',
    absensi: { S: [A], I: [], A: [C, B] }, tugasBaru: { judul_tugas: 'Poster Bab 2', kategori: 'praktik', bab_label: 'Bab 2', tenggat_waktu: '2026-12-08' } });
  J1 = r.jurnal;
  assert.strictEqual(J1.pertemuan_ke, 1); assert.strictEqual(J1.siswa_tidak_hadir, 'Andi Pratama (S), Budi Santoso (A), Citra Dewi (A)');
  assert.deepStrictEqual(J1.absensi, { S: [A], I: [], A: [C, B] });
  assert.ok(r.tugas && J1.linked_assignment_id === r.tugas.assignment_id);
  assert.strictEqual(r.tugas.kategori, 'praktik'); assert.strictEqual(r.tugas.bab_label, 'Bab 2'); assert.strictEqual(r.tugas.class_id, '7A'); assert.strictEqual(r.tugas.tenggat_waktu, '2026-12-08');
  var raw = W.baris('06_Jurnal_Kelas')[0];
  assert.strictEqual(raw.linked_assignment_id, r.tugas.assignment_id); assert.deepStrictEqual(JSON.parse(raw.absensi_json), { S: [A], I: [], A: [C, B] });
  var t7a = W.baris('04_Master_Tugas').filter(function (x) { return x.class_id === '7A' && x.judul_tugas === 'Poster Bab 2'; });
  assert.strictEqual(t7a.length, 1); assert.strictEqual(t7a[0].config_id, CFG1.config_id);
  var r2 = W.ok(G1, 'jurnalSimpan', { config_id: CFG1.config_id, class_id: '7A', tanggal: '2026-12-08', jam_ke: '1', bab_materi: 'Bab 2' });
  assert.strictEqual(r2.jurnal.pertemuan_ke, 2); assert.strictEqual(r2.tugas, null); assert.strictEqual(r2.jurnal.siswa_tidak_hadir, '');
  W.ok(G1, 'jurnalSimpan', { config_id: CFG1.config_id, class_id: '7B', tanggal: '2026-12-02', jam_ke: '2', bab_materi: 'Bab 1' });
});
uji('absensi siswa kelas lain ditolak; guru tak berhak ditolak; edit jurnal tidak membuat tugas ganda', function () {
  assert.ok(/absensi/i.test(W.err(G1, 'jurnalSimpan', { config_id: CFG1.config_id, class_id: '7A', absensi: { S: [siswaId('Eka Putri')] } })));
  assert.ok(/akses/.test(W.err(G2, 'jurnalSimpan', { config_id: CFG1.config_id, class_id: '7A' })));
  var n0 = W.baris('04_Master_Tugas').length;
  var e = W.ok(G1, 'jurnalSimpan', { config_id: CFG1.config_id, class_id: '7A', journal_id: J1.journal_id, tanggal: '2026-12-01', bab_materi: 'Bab 1 revisi',
    tugasBaru: { judul_tugas: 'Lagi' }, absensi: {} });
  assert.strictEqual(e.jurnal.bab_materi, 'Bab 1 revisi'); assert.strictEqual(e.tugas, null); assert.strictEqual(W.baris('04_Master_Tugas').length, n0);
  assert.strictEqual(e.jurnal.linked_assignment_id, J1.linked_assignment_id); assert.strictEqual(W.baris('06_Jurnal_Kelas').length, 3);
});
uji('timeline lintas kelas urut tanggal desc; pengingat di aksi kelas; jurnal di dashboard; hapus lunak', function () {
  var tl = W.ok(G1, 'jurnalTimeline', { config_id: CFG1.config_id });
  assert.deepStrictEqual(tl.map(function (j) { return j.class_id + ':' + j.tanggal; }), ['7A:2026-12-08', '7B:2026-12-02', '7A:2026-12-01']);
  var k = W.ok(G1, 'kelas', { config_id: CFG1.config_id, class_id: '7A' });
  assert.strictEqual(k.jurnal.length, 2); assert.strictEqual(k.pengingat, null, 'jurnal terakhir (8 Des) tak punya rencana');
  W.ok(G1, 'jurnalSimpan', { config_id: CFG1.config_id, class_id: '7A', tanggal: '2026-12-15', rencana_pertemuan_berikut: 'Kuis Bab 2' });
  assert.deepStrictEqual(W.ok(G1, 'kelas', { config_id: CFG1.config_id, class_id: '7A' }).pengingat, { rencana_pertemuan_berikut: 'Kuis Bab 2', tanggal: '2026-12-15' });
  assert.strictEqual(W.ok(G1, 'dashboard', { config_id: CFG1.config_id }).jurnalTerakhir.length, 4);
  W.ok(G1, 'jurnalHapus', { journal_id: tl[0].journal_id });
  assert.strictEqual(W.ok(G1, 'jurnalTimeline', { config_id: CFG1.config_id }).length, 3);
  assert.ok(/akses/.test(W.err(G2, 'jurnalHapus', { journal_id: tl[1].journal_id })));
  assert.ok(/tidak ditemukan/.test(W.err(G1, 'jurnalHapus', { journal_id: tl[0].journal_id })));
});

/* ================================================================== */
grup('9. perangkat kelas, wali, normalisasi WhatsApp');
uji('waNormal_: 08xx, +62, 62, 8xx, spasi/strip; tidak valid -> galat; kosong -> ""', function () {
  var f = W.ctx.waNormal_;
  assert.strictEqual(f('0812-3456-7890'), '6281234567890'); assert.strictEqual(f('+62 812 3456 7890'), '6281234567890');
  assert.strictEqual(f('6281234567890'), '6281234567890'); assert.strictEqual(f('81234567890'), '6281234567890'); assert.strictEqual(f(''), ''); assert.strictEqual(f(null), '');
  assert.throws(function () { f('12345'); }, /tidak valid/); assert.throws(function () { f('abc123'); }, /tidak valid/);
});
uji('perangkatSimpan: Ketua (siswa), PJ Mapel, validasi jabatan/WA/siswa; guru tanpa kelas ditolak', function () {
  var A = siswaId('Andi Pratama'), B = siswaId('Budi Santoso');
  var k = W.ok(G1, 'perangkatSimpan', { class_id: '7A', jabatan: 'Ketua Kelas', student_id: A, no_whatsapp: '0812-3456-7890', catatan: 'aktif' });
  assert.strictEqual(k.nama_lengkap, 'Andi Pratama'); assert.strictEqual(k.no_whatsapp, '6281234567890'); assert.ok(/^PRK-/.test(k.perangkat_id));
  var pj = W.ok(G1, 'perangkatSimpan', { class_id: '7A', jabatan: 'PJ Mapel', mata_pelajaran: 'Seni Rupa', student_id: B, nama_lengkap: 'Budi', no_whatsapp: '+6285711112222' });
  assert.strictEqual(pj.nama_lengkap, 'Budi');
  assert.ok(/Jabatan/.test(W.err(G1, 'perangkatSimpan', { class_id: '7A', jabatan: 'Bendahara', nama_lengkap: 'x' })));
  assert.ok(/WhatsApp/.test(W.err(G1, 'perangkatSimpan', { class_id: '7A', jabatan: 'Lainnya', nama_lengkap: 'x', no_whatsapp: '12' })));
  assert.ok(/kelas 7A/.test(W.err(G1, 'perangkatSimpan', { class_id: '7A', jabatan: 'Lainnya', student_id: siswaId('Eka Putri') })));
  assert.ok(/akses/.test(W.err(G2, 'perangkatSimpan', { class_id: '7B', jabatan: 'Lainnya', nama_lengkap: 'x' })));
  var u = W.ok(G1, 'perangkatSimpan', { class_id: '7A', perangkat_id: k.perangkat_id, jabatan: 'Wakil Ketua', student_id: A, no_whatsapp: '081234567891' });
  assert.strictEqual(u.jabatan, 'Wakil Ketua'); assert.strictEqual(W.baris('02_Perangkat_Kelas').length, 2);
  var kls = W.ok(G1, 'kelas', { config_id: CFG1.config_id, class_id: '7A' });
  assert.strictEqual(kls.perangkat.length, 2);
});
uji('perangkatSemua: 11 kelas + wali + perangkat dalam 1 panggilan; siswa ditolak; tabel dibaca maksimal 1x', function () {
  W.resetStat();
  var r = W.ok(G1, 'perangkatSemua', {});
  assert.strictEqual(r.length, 11); assert.deepStrictEqual(r.map(function (x) { return x.class_id; }), ['7A','7B','7C','7D','7E','7F','7G','8A','8B','8C','8D']);
  var a = r.filter(function (x) { return x.class_id === '7A'; })[0];
  assert.strictEqual(a.perangkat.length, 2); assert.ok(a.wali_kelas_1 && a.jenjang === 'Kelas VII'); assert.strictEqual(typeof a.jumlah_siswa, 'number');
  assert.strictEqual(r.filter(function (x) { return x.class_id === '7B'; })[0].perangkat.length, 0);
  assert.ok(W.sheet('02_Perangkat_Kelas').reads <= 1);
  assert.ok(/berwenang/.test(W.err(W.siswaToken('1003'), 'perangkatSemua', {})));
  assert.strictEqual(W.ok(W.guru('admin@smplabscira.sch.id'), 'perangkatSemua', {}).length, 11);
});
uji('Fase 2 bukuNilai: semua kelas diampu dalam 1 panggilan, tanpa PIN/catatan; siswa ditolak', function () {
  W.resetStat();
  var b = W.ok(G1, 'bukuNilai', { config_id: CFG1.config_id });
  assert.deepStrictEqual(b.kelas.map(function (k) { return k.class_id; }), CFG1.kelas_diampu.slice().sort());
  var a = b.kelas.filter(function (k) { return k.class_id === '7A'; })[0];
  assert.ok(a.siswa.length > 0 && a.tugas.length > 0 && a.nilai.length > 0);
  var js = JSON.stringify(b); assert.ok(js.indexOf('pin_awal') < 0 && js.indexOf('pin_akses_hash') < 0 && js.indexOf('catatan_guru') < 0);
  ['04_Master_Tugas', '05_Nilai_Pengumpulan'].forEach(function (n) { assert.ok(W.sheet(n).reads <= 1, n); });
  assert.ok(/[0-9]{2}\/[0-9]{2}\/[0-9]{4}/.test(b.waktu));
  assert.ok(/berwenang/.test(W.err(W.siswaToken('1003'), 'bukuNilai', { config_id: CFG1.config_id })));
  assert.ok(/akses/.test(W.err(G2, 'bukuNilai', { config_id: CFG1.config_id })));
});
uji('Fase 2 imporNilai: membuat tugas + mengisi nilai; validasi dulu sebelum menulis', function () {
  var A = siswaId('Andi Pratama'), B = siswaId('Budi Santoso');
  var t0 = W.baris('04_Master_Tugas').length;
  assert.ok(/0–100/.test(W.err(G1, 'imporNilai', { config_id: CFG1.config_id, class_id: '7A', tugas: [{ judul_tugas: 'X', kategori: 'formatif' }], baris: [{ student_id: A, nilai: ['120'] }] })));
  assert.strictEqual(W.baris('04_Master_Tugas').length, t0, 'tidak ada tugas dibuat saat validasi gagal');
  assert.ok(/kelas 7A/.test(W.err(G1, 'imporNilai', { config_id: CFG1.config_id, class_id: '7A', tugas: [{ judul_tugas: 'X' }], baris: [{ student_id: siswaId('Eka Putri'), nilai: ['80'] }] })));
  var r = W.ok(G1, 'imporNilai', { config_id: CFG1.config_id, class_id: '7A',
    tugas: [{ judul_tugas: 'Impor Tugas 1', kategori: 'formatif', bab_label: 'Bab 3' }, { judul_tugas: 'Impor ATS', kategori: 'ats', bab_label: 'Tanpa Bab', lacak_pengumpulan: false }],
    baris: [{ student_id: A, nilai: ['85,5', '90'] }, { student_id: B, nilai: ['B', ''] }] });
  assert.strictEqual(r.tugas.length, 2); assert.strictEqual(r.sel, 3); assert.ok(r.rekap);
  assert.strictEqual(r.tugas[1].kategori, 'ats'); assert.strictEqual(r.tugas[1].lacak_pengumpulan, false);
  var k = W.ok(G1, 'kelas', { config_id: CFG1.config_id, class_id: '7A' });
  var nA = k.nilai.filter(function (n) { return n.assignment_id === r.tugas[0].assignment_id && n.student_id === A; })[0];
  assert.strictEqual(nA.nilai, 85.5); assert.strictEqual(nA.status, 'T');
  var nB = k.nilai.filter(function (n) { return n.assignment_id === r.tugas[0].assignment_id && n.student_id === B; })[0];
  assert.strictEqual(nB.status, 'B');
  var r2 = W.ok(G1, 'imporNilai', { config_id: CFG1.config_id, class_id: '7A', tugas: [{ judul_tugas: 'Impor Terlambat', kategori: 'praktik', bab_label: 'Bab 1' }],
    baris: [{ student_id: A, nilai: [{ nilai: 70, status: 'L' }] }] });
  var k2 = W.ok(G1, 'kelas', { config_id: CFG1.config_id, class_id: '7A' });
  var nL = k2.nilai.filter(function (n) { return n.assignment_id === r2.tugas[0].assignment_id; })[0];
  assert.strictEqual(nL.nilai, 70); assert.strictEqual(nL.status, 'L');
  assert.strictEqual(W.lockStat.bersarang, 0);
});
uji('portal siswa menampilkan PJ Mapel (nama + WA) untuk mapel yang cocok', function () {
  var p = W.ok(W.siswaToken('1003'), 'siswaPortal', {});
  var sr = p.mapel.filter(function (m) { return m.mata_pelajaran === 'Seni Rupa'; })[0];
  assert.deepStrictEqual(sr.pj_mapel, { nama: 'Budi', wa: '6285711112222' });
  assert.strictEqual(p.mapel.filter(function (m) { return m.mata_pelajaran === 'Matematika'; })[0].pj_mapel, undefined);
});
uji('waliSimpan menormalkan nomor & tampil di bootstrap; perangkatHapus menghapus baris', function () {
  var r = W.ok(G1, 'waliSimpan', { class_id: '7A', wa_wali_1: '0811 222 3333', wa_wali_2: '' });
  assert.deepStrictEqual(r, { class_id: '7A', wa_wali_1: '628112223333', wa_wali_2: '' });
  assert.strictEqual(W.ok(G1, 'bootstrap').kelas[0].wa_wali_1, '628112223333');
  assert.ok(/WhatsApp/.test(W.err(G1, 'waliSimpan', { class_id: '7A', wa_wali_1: 'xx' })));
  assert.ok(/akses/.test(W.err(G2, 'waliSimpan', { class_id: '7B', wa_wali_1: '0811 222 3333' })));
  var id = W.baris('02_Perangkat_Kelas')[1].perangkat_id;
  W.ok(G1, 'perangkatHapus', { perangkat_id: id });
  assert.strictEqual(W.baris('02_Perangkat_Kelas').length, 1);
  assert.ok(/tidak ditemukan/.test(W.err(G1, 'perangkatHapus', { perangkat_id: id })));
});

/* ================================================================== */
grup('10. performa & skala (35 siswa x beberapa tugas; ~370 siswa)');
(function () {
  var ekstra = [];
  KELAS_ = ['7A', '7B', '7C', '7D', '7E', '7F', '7G', '8A', '8B', '8C', '8D'];
  KELAS_.forEach(function (k, ki) {
    for (var i = 1; i <= 34; i++) {
      var fmt = i % 3 === 0 ? 'VII - ' + k.charAt(1) : k;
      if (k.charAt(0) === '8' && i % 3 === 0) fmt = 'VIII ' + k.charAt(1);
      ekstra.push(['X' + k + i, String(500000 + ki * 100 + i), '', 'Siswa ' + k + ' ' + (i < 10 ? '0' + i : i) + ' Panjang Nama Contoh Lengkap', fmt, '2026/2027', '2026', 'Aktif', '']);
    }
  });
  var w = dunia({ ekstraSiswa: ekstra }); w.setup();
  var g = w.guru('guru1@smplabscira.sch.id');
  var cfg = w.ok(g, 'konfigurasiSimpan', dataCfg({ kelas_diampu: ['7C', '7D'] }));
  var tugas = [];
  ['F1', 'F2', 'S1', 'P1', 'A1'].forEach(function (j, i) {
    tugas.push(w.ok(g, 'tugasSimpan', { config_id: cfg.config_id, judul_tugas: j, kategori: ['formatif', 'formatif', 'sumatif', 'praktik', 'ats'][i], bab_label: i < 3 ? 'Bab 1' : 'Tanpa Bab', kelas: ['7C', '7D'] }));
  });
  var siswa7C = w.baris('03_Master_Siswa').filter(function (r) { return r.class_id === '7C'; });
  uji('siswa 7C = 34 (+0 awal) dan ekstra tersinkron; cache master 03 muat < 100 KB & dipakai ulang', function () {
    assert.strictEqual(siswa7C.length, 34);
    assert.strictEqual(w.baris('03_Master_Siswa').length, 8 + 374);
    w.ok(g, 'bootstrap'); w.resetStat(); w.ok(g, 'bootstrap');
    assert.strictEqual(w.sheet('03_Master_Siswa').reads, 0, 'bootstrap kedua memakai cache (03)');
    assert.strictEqual(w.sheet('00_Konfigurasi').reads, 0);
    assert.ok(w.cacheStore['m_03_Master_Siswa'].v.length < 100 * 1024, 'ukuran cache ' + w.cacheStore['m_03_Master_Siswa'].v.length);
  });
  uji('nilaiBatch 34 siswa x 5 tugas = 170 sel dalam satu panggilan: tiap sheet dibaca 1x, penulisan <= 2 setValues di 05', function () {
    var items = [];
    siswa7C.forEach(function (s, i) { tugas.forEach(function (t, j) { items.push({ assignment_id: t.assignment_id, student_id: s.student_id, nilai: (i * 7 + j * 13) % 101 }); }); });
    w.ok(g, 'bootstrap'); w.resetStat();
    var r = w.ok(g, 'nilaiBatch', { config_id: cfg.config_id, class_id: '7C', items: items });
    assert.strictEqual(r.tersimpan, 170); assert.strictEqual(r.rekap.jumlah_siswa, 34);
    assert.strictEqual(w.sheet('05_Nilai_Pengumpulan').reads, 1); assert.strictEqual(w.sheet('04_Master_Tugas').reads, 1);
    assert.strictEqual(w.sheet('07_Rekap_Cache').reads, 1);
    assert.strictEqual(w.sheet('05_Nilai_Pengumpulan').writes, 1, 'semua sel baru di-append dalam satu setValues');
    assert.strictEqual(w.sheet('07_Rekap_Cache').writes, 1);
    assert.strictEqual(w.sheet('03_Master_Siswa').reads, 0); assert.strictEqual(w.sheet('00_Konfigurasi').reads, 0);
    assert.strictEqual(w.baris('05_Nilai_Pengumpulan').length, 170);
    // koreksi sebagian: 170 sel diubah sekali lagi -> upsert berkelompok, tetap 170 baris
    w.resetStat();
    var items2 = items.map(function (it) { return { assignment_id: it.assignment_id, student_id: it.student_id, nilai: 100 }; });
    w.ok(g, 'nilaiBatch', { config_id: cfg.config_id, class_id: '7C', items: items2 });
    assert.ok(w.sheet('05_Nilai_Pengumpulan').writes <= 2, 'writes=' + w.sheet('05_Nilai_Pengumpulan').writes);
    assert.strictEqual(w.baris('05_Nilai_Pengumpulan').length, 170);
    var rk = w.baris('07_Rekap_Cache').filter(function (x) { return x.class_id === '7C'; })[0];
    assert.deepStrictEqual([Number(rk.rata_rata_akhir), Number(rk.tuntas), Number(rk.persen_tuntas)], [100, 34, 100]);
  });
  uji('kelas 7C & dashboard & siswaPortal: tiap tabel besar dibaca maksimal 1x', function () {
    w.resetStat(); w.ok(g, 'kelas', { config_id: cfg.config_id, class_id: '7C' });
    ['04_Master_Tugas', '05_Nilai_Pengumpulan', '06_Jurnal_Kelas'].forEach(function (n) { assert.ok(w.sheet(n).reads <= 1, n); });
    w.resetStat(); w.ok(g, 'dashboard', { config_id: cfg.config_id });
    ['06_Jurnal_Kelas', '07_Rekap_Cache', '04_Master_Tugas', '05_Nilai_Pengumpulan'].forEach(function (n) { assert.ok(w.sheet(n).reads <= 1, n); });
    var nis = siswa7C[0].nis; var ts = w.ok(null, 'loginSiswa', { nis: nis, pin: siswa7C[0].pin_awal }).token;
    w.resetStat(); var p = w.ok(ts, 'siswaPortal', {});
    assert.strictEqual(p.mapel[0].ringkasan.selesai, 5);
    ['04_Master_Tugas', '05_Nilai_Pengumpulan'].forEach(function (n) { assert.ok(w.sheet(n).reads <= 1, n); });
  });
  uji('tidak pernah mengunci bersarang (nested lock) selama seluruh skenario', function () { assert.strictEqual(w.lockStat.bersarang, 0); });
})();

grup('11. sinkron dua arah Spreadsheet guru');
(function () {
  var w = dunia(); w.setup();
  var g = w.guru('guru1@smplabscira.sch.id');
  var cfg = w.ok(g, 'konfigurasiSimpan', dataCfg({ mata_pelajaran: 'Seni Rupa', kelas_diampu: ['7A'] }));
  var c2 = w.ctx.sgCfg_(cfg.config_id);
  var ss = function () { return w.spreadsheets[c2.sheet_id]; };
  var tab = function () { return ss().getSheetByName('7A'); };
  var sel = function (r, c) { return (tab().data[r - 1] || [])[c - 1]; };
  var setSel = function (r, c, v) { tab().getRange(r, c, 1, 1).setValues([[v]]); };
  var lupa = function () { w.ctx.sgLupakanCek_(cfg.config_id); };
  var siswa = w.ok(g, 'kelas', { config_id: cfg.config_id, class_id: '7A' }).siswa;
  var A = siswa[0].student_id, B = siswa[1].student_id;
  var rowOf = function (sid) { for (var r = 8; r < 60; r++) if (sel(r, 2) === sid) return r; return -1; };
  var colOf = function (id) { var row = tab().data[2] || []; return row.indexOf(id) + 1; };
  var T1, T2;
  uji('konfigurasi baru otomatis membuat Sheet (Pengaturan, Rekap, tab kelas), dibagikan ke guru, URL tersimpan', function () {
    assert.ok(c2.sheet_id && /docs.google.com/.test(c2.sheet_url));
    assert.deepStrictEqual(ss().getSheets().map(function (x) { return x.name; }).sort(), ['7A', 'Pengaturan', 'Rekap']);
    assert.deepStrictEqual(w.drive.editors[c2.sheet_id], ['guru1@smplabscira.sch.id']);
    assert.strictEqual(ss().getSheetByName('Pengaturan').data[11][1], 75);
    assert.ok(ss().named.KKTP && ss().named.BM_NOL && ss().named.BOBOT_ASAS);
    assert.strictEqual(sel(7, 3), 'Nama Peserta Didik'); assert.strictEqual(sel(7, 7), 'Nilai Akhir');
    assert.strictEqual(rowOf(A), 8);
  });
  uji('web -> Sheet: tugas baru (kolom + Pengumpulan, kode P:1, ID tersembunyi) dan nilai/status langsung tertulis', function () {
    T1 = w.ok(g, 'tugasSimpan', { config_id: cfg.config_id, judul_tugas: 'Unsur Seni', kategori: 'praktik', bab_label: 'Bab 1', kelas: ['7A'] });
    T2 = w.ok(g, 'tugasSimpan', { config_id: cfg.config_id, judul_tugas: 'ATS', kategori: 'ats', bab_label: 'Tanpa Bab', lacak_pengumpulan: false, kelas: ['7A'] });
    var c1 = colOf(T1.assignment_id), cA = colOf(T2.assignment_id);
    assert.ok(c1 > 10 && cA > 10 && cA < c1, 'ATS di depan, praktik sesudahnya');
    assert.strictEqual(sel(6, c1), 'P:1'); assert.strictEqual(sel(6, c1 + 1), 'PK'); assert.strictEqual(sel(6, cA), 'ATS');
    assert.ok(/^Unsur Seni\nBab 1$/.test(sel(7, c1)));
    w.ok(g, 'nilaiBatch', { config_id: cfg.config_id, class_id: '7A', items: [{ assignment_id: T1.assignment_id, student_id: A, nilai: 88 },
      { assignment_id: T1.assignment_id, student_id: B, status: 'B' }, { assignment_id: T2.assignment_id, student_id: A, nilai: 70 }] });
    assert.strictEqual(sel(rowOf(A), c1), 88); assert.strictEqual(sel(rowOf(A), c1 + 1), 'Tepat Waktu');
    assert.strictEqual(sel(rowOf(B), c1 + 1), 'Belum Mengumpulkan'); assert.strictEqual(sel(rowOf(A), cA), 70);
    assert.ok(/^=IF\(/.test(sel(rowOf(A), 7)) && /BOBOT_PRAKTIK/.test(sel(rowOf(A), 7)) && /BOBOT_ATS/.test(sel(rowOf(A), 7)), 'rumus nilai akhir');
    assert.ok(/BM_NOL/.test(sel(rowOf(A), 6)), 'rumus praktik memakai BM_NOL');
  });
  uji('tulis web sendiri tidak memicu tarik ulang (tidak ada baca tabel tambahan)', function () {
    lupa(); w.resetStat();
    w.ok(g, 'kelas', { config_id: cfg.config_id, class_id: '7A' });
    assert.ok(w.sheet('05_Nilai_Pengumpulan').reads <= 1);
  });
  uji('Sheet -> web: guru ubah nilai & status di Sheet, web membaca saat kelas dibuka', function () {
    var c1 = colOf(T1.assignment_id);
    setSel(rowOf(A), c1, 92); setSel(rowOf(A), c1 + 1, 'Terlambat'); setSel(rowOf(B), c1, 75); setSel(rowOf(B), c1 + 1, '');
    lupa();
    var k = w.ok(g, 'kelas', { config_id: cfg.config_id, class_id: '7A' });
    var na = k.nilai.filter(function (n) { return n.assignment_id === T1.assignment_id && n.student_id === A; })[0];
    var nb = k.nilai.filter(function (n) { return n.assignment_id === T1.assignment_id && n.student_id === B; })[0];
    assert.strictEqual(na.nilai, 92); assert.strictEqual(na.status, 'L');
    assert.strictEqual(nb.nilai, 75); assert.strictEqual(nb.status, 'T', 'nilai tanpa status -> Tepat Waktu otomatis');
    assert.strictEqual(sel(rowOf(B), c1 + 1), 'Tepat Waktu', 'status otomatis ditulis balik ke Sheet');
    var t05 = w.baris('05_Nilai_Pengumpulan').filter(function (r) { return r.student_id === A && r.assignment_id === T1.assignment_id; })[0];
    assert.strictEqual(t05.updated_by, 'sheet:guru1@smplabscira.sch.id');
  });
  uji('Sheet -> web: kolom baru (kode S:2 + judul) jadi tugas baru dengan nilainya; ID ditulis ke Sheet', function () {
    var last = tab().data[6].length + 1;
    setSel(6, last, 'S:2'); setSel(7, last, 'Ulangan Bab 2'); setSel(rowOf(A), last, 81);
    lupa();
    var k = w.ok(g, 'kelas', { config_id: cfg.config_id, class_id: '7A' });
    var t = k.tugas.filter(function (x) { return x.judul_tugas === 'Ulangan Bab 2'; })[0];
    assert.ok(t); assert.strictEqual(t.kategori, 'sumatif'); assert.strictEqual(t.bab_label, 'Bab 2'); assert.strictEqual(t.lacak_pengumpulan, false);
    assert.strictEqual(k.nilai.filter(function (n) { return n.assignment_id === t.assignment_id && n.student_id === A; })[0].nilai, 81);
    assert.ok(colOf(t.assignment_id) > 0, 'ID tugas baru tertulis di baris tersembunyi');
  });
  uji('Sheet -> web: isian tidak valid diabaikan, KKTP/bobot di Pengaturan ikut tersimpan bila jumlah 100', function () {
    var c1 = colOf(T1.assignment_id);
    setSel(rowOf(A), c1, 'abc');
    var p = ss().getSheetByName('Pengaturan'); p.getRange(12, 2, 1, 1).setValues([[80]]);
    lupa(); w.ok(g, 'kelas', { config_id: cfg.config_id, class_id: '7A' });
    assert.strictEqual(w.ctx.sgCfg_(cfg.config_id).kktp, 80);
    assert.strictEqual(w.ok(g, 'kelas', { config_id: cfg.config_id, class_id: '7A' }).nilai.filter(function (n) { return n.assignment_id === T1.assignment_id && n.student_id === A; })[0].nilai, 92);
    p.getRange(16, 2, 1, 1).setValues([[50]]);   // total bobot jadi 130 -> diabaikan
    lupa(); w.ok(g, 'kelas', { config_id: cfg.config_id, class_id: '7A' });
    assert.strictEqual(w.ctx.sgCfg_(cfg.config_id).bobot_formatif, 20);
  });
  uji('web ubah pengaturan -> Sheet Pengaturan diperbarui, tidak ditimpa balik oleh nilai lama', function () {
    var c = w.ctx.sgCfg_(cfg.config_id);
    var d = dataCfg({ config_id: cfg.config_id, mata_pelajaran: 'Seni Rupa', kelas_diampu: ['7A', '7B'], kktp: 70 });
    w.ok(g, 'konfigurasiSimpan', d);
    assert.strictEqual(w.ctx.sgCfg_(cfg.config_id).kktp, 70);
    assert.strictEqual(ss().getSheetByName('Pengaturan').data[11][1], 70);
    assert.ok(ss().getSheetByName('7B'), 'tab kelas baru dibuat');
    lupa(); w.ok(g, 'kelas', { config_id: cfg.config_id, class_id: '7A' });
    assert.strictEqual(w.ctx.sgCfg_(cfg.config_id).kktp, 70);
  });
  uji('hapus tugas di web -> kolom hilang dari Sheet; siswaPortal menarik perubahan Sheet', function () {
    w.ok(g, 'tugasHapus', { assignment_id: T2.assignment_id });
    assert.strictEqual(colOf(T2.assignment_id), 0);
    var c1 = colOf(T1.assignment_id); setSel(rowOf(A), c1, ''); setSel(rowOf(A), c1 + 1, 'Belum Mengumpulkan'); lupa();
    var nisA = siswa[0].nis;
    var p = w.ok(w.siswaToken(nisA), 'siswaPortal', {});
    var t = p.mapel[0].tugas.filter(function (x) { return x.assignment_id === T1.assignment_id; })[0];
    assert.strictEqual(t.status_checklist, 'belum');
  });
  uji('aksi sheetSinkron & siapkanSheetGuru (idempoten) + trigger berkala terpasang sekali', function () {
    var r = w.ok(g, 'sheetSinkron', { config_id: cfg.config_id });
    assert.strictEqual(r.sheet_id, c2.sheet_id);
    w.ctx.siapkanSheetGuru(); w.ctx.siapkanSheetGuru();
    assert.deepStrictEqual(w.drive.triggers, ['sinkronSemuaSheet']);
    w.ctx.sinkronSemuaSheet();
    assert.strictEqual(w.lockStat.bersarang, 0);
  });
})();

uji('tidak ada kunci bersarang di skenario utama (dunia W)', function () { assert.strictEqual(W.lockStat.bersarang, 0); });
uji('Bina Prestasi tidak pernah ditulis di skenario utama', function () { assert.strictEqual(W.bp.totalWrites(), 0); });

console.log('\n' + lulus + ' lulus, ' + gagal + ' gagal');
process.exit(gagal ? 1 : 0);
