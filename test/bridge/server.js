/* Jembatan uji: menjalankan Code.gs ASLI (di mock GAS dalam memori) dan menyajikan Index.html dengan shim
 * google.script.run -> fetch('/api'). Hanya untuk pengujian; tidak di-deploy.
 * Jalankan: node test/bridge/server.js   (PORT=8765 bawaan) */
var http = require('http'), fs = require('fs'), path = require('path');
var buatDunia = require('../mock').buatDunia;

var GURU = { email: 'guru.uji@smplabscira.sch.id', password: 'sandiuji123', nama: 'Guru Uji' };
var ADMIN = { email: 'admin.uji@smplabscira.sch.id', password: 'adminuji123', nama: 'Admin Uji' };
var NAMA = ['Andi Pratama','Budi Santoso','Citra Dewi','Dian Lestari','Eka Putri','Fajar Nugroho','Gita Savitri','Hana Pertiwi','Indra Kusuma','Joko Widodo Uji','Kirana Sari','Lutfi Hakim'];

function bangun() {
  var w = buatDunia();
  var bp = w.SpreadsheetApp.create('Bina Prestasi (palsu)');
  w.ctx.CONFIG.BINA_PRESTASI_ID = bp.getId();
  var salt = 'garam', h = function (pw) { return w.ctx.hashBP_(pw, salt); };
  bp.seed('Pengguna', [['ID','Email','Nama','Peran','Aktif','Hash Password','Salt','Terkunci Sampai'],
    ['U1', GURU.email, GURU.nama, 'Guru', 'Ya', h(GURU.password), salt, ''],
    ['U2', ADMIN.email, ADMIN.nama, 'Admin', 'Ya', h(ADMIN.password), salt, '']]);
  var rows = [['ID','NIS','NISN','Nama','Kelas','TA Kelas','Angkatan','Status','Catatan']];
  NAMA.forEach(function (n, i) { rows.push(['S' + (i + 1), String(2001 + i), '', n, i < 7 ? '7A' : 'VII - B', '2026/2027', '2026', 'Aktif', '']); });
  bp.seed('Siswa', rows);
  w.ctx.setup();
  return w;
}
var W = bangun();
var siswaRows = W.spreadsheets[W.props.DB_ID].getSheetByName('03_Master_Siswa').data;
var hd = siswaRows[0], iNis = hd.indexOf('nis'), iPin = hd.indexOf('pin_awal'), iNama = hd.indexOf('nama_lengkap'), iKls = hd.indexOf('class_id');
var siswa = siswaRows.slice(1).filter(function (r) { return r[iNis]; }).map(function (r) { return { nis: r[iNis], pin: r[iPin], nama: r[iNama], kelas: r[iKls] }; });
var pinAdmin = (W.logs.join('\n').match(/\b(\d{6})\b/) || [])[1];
var SEED = { guru: GURU, admin: ADMIN, siswa: siswa, pinAdminCadangan: pinAdmin, adminCadangan: 'farel.pramudya@smplabscira.sch.id' };

var SHIM = '<script>(function(){function mk(ok,fail){return{withSuccessHandler:function(f){return mk(f,fail)},withFailureHandler:function(f){return mk(ok,f)},' +
  'api:function(a,t,d){fetch("/api",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({aksi:a,token:t,data:d})}).then(function(r){return r.json()}).then(function(j){ok&&ok(j)},function(e){fail&&fail({message:String(e)})})}}}' +
  'window.google={script:{run:mk(null,null)}};})();</script>\n';

http.createServer(function (req, res) {
  if (req.method === 'POST' && req.url === '/api') {
    var b = ''; req.on('data', function (c) { b += c; });
    req.on('end', function () {
      var p = JSON.parse(b || '{}'), out;
      try { out = JSON.parse(JSON.stringify(W.ctx.api(p.aksi, p.token || null, p.data === undefined ? {} : p.data))); } catch (e) { out = { ok: false, error: String(e && e.message || e) }; }
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out));
    });
  } else if (req.url === '/__seed') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(SEED)); }
  else if (req.url === '/' || req.url.indexOf('/index') === 0) {
    var html = fs.readFileSync(path.join(__dirname, '..', '..', 'apps-script', 'Index.html'), 'utf8');
    html = html.replace('<script>\n/* ====', SHIM + '<script>\n/* ====');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html);
  } else { res.writeHead(404); res.end('tidak ada'); }
}).listen(process.env.PORT || 8765, function () {
  console.log('Bridge siap di http://localhost:' + (process.env.PORT || 8765));
  console.log('Guru BP    :', GURU.email, '/', GURU.password);
  console.log('Admin BP   :', ADMIN.email, '/', ADMIN.password);
  console.log('Admin cadangan PIN:', pinAdmin);
  console.log('Siswa      : NIS', siswa[0].nis, 'PIN', siswa[0].pin, '(' + siswa[0].nama + ', ' + siswa[0].kelas + ')');
});
