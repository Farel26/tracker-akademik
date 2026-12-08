/**
 * Mock minimal Google Apps Script untuk menguji Code.gs di Node (tanpa menyentuh Google apa pun).
 * Berisi: SpreadsheetApp (sheet dalam memori), CacheService, PropertiesService, LockService,
 * Utilities, Logger, HtmlService. Setiap sheet menghitung `reads` (getDataRange) dan `writes`
 * (setValues/appendRow/setValue/deleteRow) agar performa bisa diuji.
 */
var crypto = require('crypto');
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var MTIME = 0;
function sentuh_(ss) { if (ss) ss.mtime = MTIME = Math.max(Date.now(), MTIME + 1); }
function MockSheet(ss, name) {
  this.ss = ss; this.name = name; this.data = []; this.reads = 0; this.writes = 0; this.frozen = 0;
}
MockSheet.prototype._lastRow = function () {
  for (var r = this.data.length - 1; r >= 0; r--) {
    if ((this.data[r] || []).some(function (x) { return x !== '' && x !== null && x !== undefined; })) return r + 1;
  }
  return 0;
};
MockSheet.prototype._lastCol = function () {
  var m = 0;
  this.data.forEach(function (row) {
    for (var c = (row || []).length - 1; c >= 0; c--) { if (row[c] !== '' && row[c] !== null && row[c] !== undefined) { m = Math.max(m, c + 1); break; } }
  });
  return m;
};
MockSheet.prototype.getLastRow = function () { return this._lastRow(); };
MockSheet.prototype.getLastColumn = function () { return this._lastCol(); };
MockSheet.prototype.getMaxRows = function () { return 1000; };
MockSheet.prototype.getMaxColumns = function () { return Math.max(26, this._lastCol()); };
MockSheet.prototype.clear = function () { this.data = []; this.writes++; sentuh_(this.ss); return this; };
MockSheet.prototype.setFrozenRows = function (n) { this.frozen = n; };
MockSheet.prototype.getName = function () { return this.name; };
MockSheet.prototype.getDataRange = function () {
  this.reads++;
  var lr = Math.max(this._lastRow(), 1), lc = Math.max(this._lastCol(), 1);
  return new MockRange(this, 1, 1, lr, lc);
};
MockSheet.prototype.getRange = function (r, c, nr, nc) { return new MockRange(this, r, c, nr || 1, nc || 1); };
MockSheet.prototype.appendRow = function (arr) {
  this.writes++; sentuh_(this.ss);
  var r = this._lastRow();
  this.data[r] = arr.slice();
};
MockSheet.prototype.deleteRow = function (n) { this.writes++; sentuh_(this.ss); this.data.splice(n - 1, 1); };

function MockRange(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
MockRange.prototype.getValues = function () {
  var out = [];
  for (var i = 0; i < this.nr; i++) {
    var row = [];
    for (var j = 0; j < this.nc; j++) {
      var v = (this.sh.data[this.r - 1 + i] || [])[this.c - 1 + j];
      row.push(v === undefined || v === null ? '' : v);
    }
    out.push(row);
  }
  return out;
};
MockRange.prototype.setValues = function (vals) {
  if (!Array.isArray(vals) || vals.length !== this.nr) throw new Error('Jumlah baris data (' + (vals && vals.length) + ') tidak cocok dengan rentang (' + this.nr + ').');
  var self = this;
  vals.forEach(function (row, i) {
    if (row.length !== self.nc) throw new Error('Jumlah kolom data (' + row.length + ') tidak cocok dengan rentang (' + self.nc + ').');
    var tr = self.sh.data[self.r - 1 + i] = self.sh.data[self.r - 1 + i] || [];
    row.forEach(function (v, j) { tr[self.c - 1 + j] = v; });
  });
  this.sh.writes++; sentuh_(this.sh.ss);
  return this;
};
MockRange.prototype.setValue = function (v) { return this.setValues([[v]]); };
MockRange.prototype.getValue = function () { return this.getValues()[0][0]; };
MockRange.prototype.setNumberFormat = function () { return this; };
MockRange.prototype.setFontWeight = function () { return this; };
MockRange.prototype.clearContent = function () { this.sh.writes++; return this; };

function MockSpreadsheet(id, name) {
  this.id = id; this.name = name; this.mtime = 0; this.named = {}; this.sheets = [new MockSheet(this, 'Sheet1')];
}
MockSpreadsheet.prototype.getId = function () { return this.id; };
MockSpreadsheet.prototype.getName = function () { return this.name; };
MockSpreadsheet.prototype.getUrl = function () { return 'https://docs.google.com/spreadsheets/d/' + this.id + '/edit'; };
MockSpreadsheet.prototype.getSheetByName = function (n) { return this.sheets.filter(function (s) { return s.name === n; })[0] || null; };
MockSpreadsheet.prototype.setNamedRange = function (n, r) { this.named[n] = r; };
MockSpreadsheet.prototype.getSheets = function () { return this.sheets.slice(); };
MockSpreadsheet.prototype.insertSheet = function (n) { var s = new MockSheet(this, n); this.sheets.push(s); return s; };
MockSpreadsheet.prototype.deleteSheet = function (s) { this.sheets = this.sheets.filter(function (x) { return x !== s; }); };
MockSpreadsheet.prototype.totalWrites = function () { return this.sheets.reduce(function (a, s) { return a + s.writes; }, 0); };
/** Bantu seed: isi sheet dari array of array (baris pertama = header). */
MockSpreadsheet.prototype.seed = function (nama, rows) {
  var s = this.getSheetByName(nama) || this.insertSheet(nama);
  s.data = rows.map(function (r) { return r.slice(); });
  s.writes = 0;
  return s;
};

function buatDunia() {
  var spreadsheets = {};
  var counter = 0;
  var props = {}, cacheStore = {}, jam = { offset: 0 };
  var logs = [];
  var lockDipegang = false;
  var lockStat = { dipakai: 0, bersarang: 0 };

  var SpreadsheetApp = {
    flush: function () {},
    create: function (nama) { var id = 'MOCKDB' + (++counter); var ss = new MockSpreadsheet(id, nama); spreadsheets[id] = ss; return ss; },
    openById: function (id) { if (!spreadsheets[id]) throw new Error('Spreadsheet tidak ditemukan: ' + id); return spreadsheets[id]; }
  };
  var drive = { folders: [], editors: {}, triggers: [] };
  var DriveApp = {
    getFileById: function (id) {
      var ss = spreadsheets[id]; if (!ss) throw new Error('File tidak ditemukan: ' + id);
      return { getLastUpdated: function () { return new Date(ss.mtime || 0); }, moveTo: function (f) { ss.folder = f.nama; },
        addEditor: function (e) { (drive.editors[id] = drive.editors[id] || []).push(e); }, getUrl: function () { return ss.getUrl(); } };
    },
    getFoldersByName: function (n) { var l = drive.folders.filter(function (f) { return f.nama === n; }); var i = 0; return { hasNext: function () { return i < l.length; }, next: function () { return l[i++]; } }; },
    createFolder: function (n) { var f = { nama: n }; drive.folders.push(f); return f; }
  };
  var ScriptApp = {
    getProjectTriggers: function () { return drive.triggers.map(function (h) { return { getHandlerFunction: function () { return h; } }; }); },
    newTrigger: function (h) { var b = { timeBased: function () { return b; }, everyMinutes: function () { return b; }, create: function () { drive.triggers.push(h); } }; return b; }
  };
  var CacheService = {
    getScriptCache: function () {
      return {
        get: function (k) { var e = cacheStore[k]; if (!e) return null; if (e.exp <= Date.now() + jam.offset) { delete cacheStore[k]; return null; } return e.v; },
        put: function (k, v, detik) {
          if (String(v).length > 100 * 1024) throw new Error('Argumen terlalu besar: value');
          cacheStore[k] = { v: String(v), exp: Date.now() + jam.offset + (detik || 600) * 1000 };
        },
        remove: function (k) { delete cacheStore[k]; }
      };
    }
  };
  var PropertiesService = {
    getScriptProperties: function () {
      return { getProperty: function (k) { return props[k] === undefined ? null : props[k]; }, setProperty: function (k, v) { props[k] = String(v); } };
    }
  };
  var LockService = {
    getScriptLock: function () {
      return {
        waitLock: function () { if (lockDipegang) { lockStat.bersarang++; throw new Error('Kunci sudah dipegang (nested lock)'); } lockDipegang = true; lockStat.dipakai++; },
        releaseLock: function () { lockDipegang = false; }
      };
    }
  };
  function bytes(input) {
    if (typeof input === 'string') return Buffer.from(input, 'utf8');
    return Buffer.from(input.map(function (b) { return b & 255; }));
  }
  var Utilities = {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF_8' },
    computeDigest: function (alg, input) {
      var d = crypto.createHash('sha256').update(bytes(input)).digest();
      return Array.prototype.map.call(d, function (b) { return b > 127 ? b - 256 : b; });   // byte bertanda seperti Apps Script
    },
    base64Encode: function (input) { return bytes(input).toString('base64'); },
    base64EncodeWebSafe: function (input) { return bytes(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'); },
    getUuid: function () { return crypto.randomUUID(); },
    formatDate: function (date, tz, fmt) {
      var off = tz === 'Asia/Jakarta' ? 7 * 3600000 : 0;
      var d = new Date(date.getTime() + off);
      var p = function (n, w) { return ('0000' + n).slice(-w); };
      var vals = { yyyy: p(d.getUTCFullYear(), 4), MM: p(d.getUTCMonth() + 1, 2), dd: p(d.getUTCDate(), 2),
        HH: p(d.getUTCHours(), 2), mm: p(d.getUTCMinutes(), 2), ss: p(d.getUTCSeconds(), 2) };
      return fmt.replace(/'([^']*)'|yyyy|MM|dd|HH|mm|ss/g, function (m, lit) { return lit !== undefined ? lit : vals[m]; });
    }
  };
  var Logger = { log: function (x) { logs.push(String(x)); } };
  var HtmlService = {
    XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
    createHtmlOutputFromFile: function (n) {
      var o = { file: n, setTitle: function () { return o; }, addMetaTag: function () { return o; }, setXFrameOptionsMode: function () { return o; } };
      return o;
    }
  };

  var sandbox = { DriveApp: DriveApp, ScriptApp: ScriptApp, SpreadsheetApp: SpreadsheetApp, CacheService: CacheService, PropertiesService: PropertiesService, LockService: LockService,
    Utilities: Utilities, Logger: Logger, HtmlService: HtmlService, console: console };
  var ctx = vm.createContext(sandbox);
  var kode = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8');
  vm.runInContext(kode, ctx, { filename: 'Code.gs' });
  var sinkron = path.join(__dirname, '..', 'apps-script', 'Sinkron.gs');
  if (fs.existsSync(sinkron)) vm.runInContext(fs.readFileSync(sinkron, 'utf8'), ctx, { filename: 'Sinkron.gs' });

  return { drive: drive, ctx: ctx, spreadsheets: spreadsheets, props: props, cacheStore: cacheStore, logs: logs, jam: jam, lockStat: lockStat,
    SpreadsheetApp: SpreadsheetApp };
}

module.exports = { buatDunia: buatDunia, MockSpreadsheet: MockSpreadsheet };
