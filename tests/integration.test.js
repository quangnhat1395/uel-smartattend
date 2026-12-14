'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT_DIR = path.join(__dirname, '..');

const UELToken = require('../qr-token.js');
const UELImport = require('../import-parser.js');
const UELXlsx = require('../xlsx-writer.js');
const UELAttendance = require('../attendance-core.js');
const UELStats = require('../stats-engine.js');
const UELExcelExport = require('../excel-export.js');

function normalizeRowForRoundTrip(row) {
  if (!Array.isArray(row)) return [];
  const out = [];
  for (let i = 0; i < row.length; i++) {
    const val = row[i];
    out.push(val === undefined || val === null ? '' : String(val));
  }
  while (out.length > 0 && out[out.length - 1] === '') {
    out.pop();
  }
  return out;
}

describe('Cross-module End-to-End Workflow (CSV -> Attendance/QR -> Stats -> Excel Round-Trip)', () => {
  it('parses sample-class.csv, runs QR & manual attendance workflows, cross-checks Stats vs ExcelExport 1-for-1, and round-trips .xlsx & CSV', async () => {
    // 1. Parse sample-class.csv with import-parser.js
    const csvPath = path.join(ROOT_DIR, 'sample-class.csv');
    const csvRaw = fs.readFileSync(csvPath, 'utf8');
    const parsedSheets = UELImport.sheetsFromText(csvRaw, 'sample-class.csv');
    const importResult = UELImport.parseClassSheets(parsedSheets, 'sample-class.csv');

    assert.equal(importResult.ok, true);
    assert.ok(importResult.cls);
    assert.equal(importResult.stats.imported, 64);
    assert.equal(importResult.cls.classCode, '262BMA204505');
    assert.match(importResult.cls.courseName, /262BMA2045/);
    assert.equal(importResult.cls.startDate, '16/12/2026');
    assert.equal(importResult.cls.endDate, '03/03/2027');
    assert.equal(importResult.cls.dayOfWeek, 'Thứ 4');

    // 2. Normalize class record with attendance-core.js
    const cls = UELAttendance.normalizeClassRecord(importResult.cls);
    assert.ok(cls);
    assert.equal(cls.students.length, 64);
    assert.equal(cls.sessions.length, 12); // Weekly from 16/12/2026 to 03/03/2027 inclusive
    assert.equal(cls.sessions[0].id, 'buoi_1');
    assert.equal(cls.sessions[0].date, '16/12/2026');
    assert.equal(cls.sessions[11].id, 'buoi_12');
    assert.equal(cls.sessions[11].date, '03/03/2027');

    const classes = [cls];
    const qrCfg = UELToken.normalizeSettings(10, 60);
    assert.deepEqual(qrCfg, { qrRotateSec: 10, qrFillSec: 60 });

    // 3. Simulate QR token generation & validation (qr-token.js)
    const fixedNowMs = Date.UTC(2026, 11, 16, 7, 30, 0);
    const slot1 = UELToken.slotIndex(qrCfg.qrRotateSec, fixedNowMs);
    const validTokenS1 = UELToken.computeToken(cls.id, 'buoi_1', slot1);

    const scanOk = UELToken.validateScan({
      classId: cls.id,
      sessionId: 'buoi_1',
      slot: slot1,
      token: validTokenS1,
      rotateSec: qrCfg.qrRotateSec,
      fillSec: qrCfg.qrFillSec,
      paused: false,
      nowMs: fixedNowMs + 3000
    });
    assert.equal(scanOk.ok, true);
    assert.equal(scanOk.code, 'OK');
    assert.equal(scanOk.expiresAt, fixedNowMs + 3000 + 60000);

    const scanBadToken = UELToken.validateScan({
      classId: cls.id,
      sessionId: 'buoi_1',
      slot: slot1,
      token: 'WRONG9',
      rotateSec: qrCfg.qrRotateSec,
      fillSec: qrCfg.qrFillSec,
      paused: false,
      nowMs: fixedNowMs + 3000
    });
    assert.equal(scanBadToken.ok, false);
    assert.equal(scanBadToken.code, 'BAD_TOKEN');

    const scanStale = UELToken.validateScan({
      classId: cls.id,
      sessionId: 'buoi_1',
      slot: slot1,
      token: validTokenS1,
      rotateSec: qrCfg.qrRotateSec,
      fillSec: qrCfg.qrFillSec,
      paused: false,
      nowMs: fixedNowMs + 60000 // Exceeds 10s window + 20s grace
    });
    assert.equal(scanStale.ok, false);
    assert.equal(scanStale.code, 'STALE');

    // Paused mode bypasses freshness expiration
    const scanPaused = UELToken.validateScan({
      classId: cls.id,
      sessionId: 'buoi_1',
      slot: slot1,
      token: validTokenS1,
      rotateSec: qrCfg.qrRotateSec,
      fillSec: qrCfg.qrFillSec,
      paused: true,
      nowMs: fixedNowMs + 600000
    });
    assert.equal(scanPaused.ok, true);

    // 4. Simulate checkins & manual/bulk operations in Session 1 (buoi_1)
    // Student 1: K269990001 - Phan Hoài Khánh Mai (P via QR, comma bonus "1,5", matched by last name)
    const c1 = UELAttendance.recordStudentCheckin(
      classes,
      {
        classId: cls.id,
        sessionId: 'buoi_1',
        mssvRaw: 'k269990001',
        fullNameRaw: 'Mai',
        status: 'P',
        method: 'QR',
        token: validTokenS1,
        bonus: '1,5',
        note: 'Phát biểu xây dựng bài'
      },
      { nowTimeStr: '07:31:05' }
    );
    assert.equal(c1.ok, true);
    assert.equal(c1.alreadyChecked, false);
    assert.equal(c1.bonus, 1.5);
    assert.equal(c1.record.status, 'P');

    // Student 2: K269990002 - Huỳnh Mỹ An (L via QR, accent-stripped fullName, note + bonus)
    const c2 = UELAttendance.recordStudentCheckin(
      classes,
      {
        classId: cls.id,
        sessionId: 'buoi_1',
        mssvRaw: 'K269990002',
        fullNameRaw: 'huynh my an',
        status: 'L',
        method: 'QR',
        token: validTokenS1,
        bonus: 0.75,
        note: 'Kẹt xe xa lộ'
      },
      { nowTimeStr: '07:48:12' }
    );
    assert.equal(c2.ok, true);
    assert.equal(c2.record.status, 'L');
    assert.equal(c2.bonus, 0.75);

    // Student 3: K269990003 - Võ Phương Bảo Thuận (E via QR with excuse note)
    const c3 = UELAttendance.recordStudentCheckin(
      classes,
      {
        classId: cls.id,
        sessionId: 'buoi_1',
        mssvRaw: 'K269990003',
        fullNameRaw: 'Võ Phương Bảo Thuận',
        status: 'E',
        method: 'QR',
        token: validTokenS1,
        note: 'Có giấy khám bệnh'
      },
      { nowTimeStr: '07:20:00' }
    );
    assert.equal(c3.ok, true);
    assert.equal(c3.record.status, 'E');

    // Student 64: K269990064 - Huỳnh Khánh Văn Nhi (name mismatch rejected first, then valid checkin)
    const mismatchRes = UELAttendance.recordStudentCheckin(classes, {
      classId: cls.id,
      sessionId: 'buoi_1',
      mssvRaw: 'K269990064',
      fullNameRaw: 'Nguyễn Văn Sai Tên',
      status: 'P'
    });
    assert.equal(mismatchRes.ok, false);
    assert.equal(mismatchRes.code, 'NAME_MISMATCH');

    const c64 = UELAttendance.recordStudentCheckin(
      classes,
      {
        classId: cls.id,
        sessionId: 'buoi_1',
        mssvRaw: 'K269990064',
        fullNameRaw: 'huynh khanh van nhi',
        status: 'P',
        method: 'QR',
        token: validTokenS1,
        bonus: '0,25'
      },
      { nowTimeStr: '07:33:00' }
    );
    assert.equal(c64.ok, true);
    assert.equal(c64.bonus, 0.25);

    // Unknown student blocked when allowUnknown is false
    const blockedUnknown = UELAttendance.recordStudentCheckin(classes, {
      classId: cls.id,
      sessionId: 'buoi_1',
      mssvRaw: 'K264099999',
      fullNameRaw: 'Đỗ Hoàng Phúc',
      allowUnknown: false
    });
    assert.equal(blockedUnknown.ok, false);
    assert.equal(blockedUnknown.code, 'NOT_IN_LIST');
    assert.equal(cls.students.length, 64);

    // dryRun with allowUnknown: true does NOT mutate cls.students or cls.attendance
    const dryRunUnknown = UELAttendance.recordStudentCheckin(classes, {
      classId: cls.id,
      sessionId: 'buoi_1',
      mssvRaw: 'K264099999',
      fullNameRaw: 'Đỗ Hoàng Phúc',
      allowUnknown: true,
      bonus: '2',
      dryRun: true
    });
    assert.equal(dryRunUnknown.ok, true);
    assert.equal(dryRunUnknown.dryRun, true);
    assert.equal(dryRunUnknown.wouldAdd, true);
    assert.equal(cls.students.length, 64);
    assert.equal(cls.attendance.buoi_1.K264099999, undefined);

    // Real checkin with allowUnknown: true appends student #65 ('Bổ sung')
    const addedUnknown = UELAttendance.recordStudentCheckin(
      classes,
      {
        classId: cls.id,
        sessionId: 'buoi_1',
        mssvRaw: 'k264099999',
        fullNameRaw: 'Đỗ Hoàng Phúc',
        status: 'P',
        method: 'QR',
        token: validTokenS1,
        bonus: '1,25',
        allowUnknown: true
      },
      { nowTimeStr: '07:35:00' }
    );
    assert.equal(addedUnknown.ok, true);
    assert.equal(cls.students.length, 65);
    assert.equal(addedUnknown.student.classSv, 'Bổ sung');
    assert.equal(addedUnknown.record.note, 'SV ngoài danh sách Excel');
    assert.equal(addedUnknown.bonus, 1.25);

    // Bulk mark remaining unchecked students in buoi_1 as Absent ('A')
    // Checked so far in buoi_1: 5 students (c1: P, c2: L, c3: E, c64: P, addedUnknown: P) -> 60 remaining
    const markedAbsentCount = UELAttendance.markRemainingAbsent(cls, 'buoi_1', '09:00:00');
    assert.equal(markedAbsentCount, 60);

    const statsBuoi1 = UELStats.computeSessionStats(cls, 'buoi_1');
    assert.deepEqual(statsBuoi1, {
      total: 65,
      countP: 3,
      countL: 1,
      countE: 1,
      countA: 60,
      unchecked: 0,
      presentChipCount: 4, // 3 P + 1 L
      hasData: true
    });

    // 5. Session 2 (buoi_2) & Session 3 (buoi_3): manual toggles, notes, bonuses, re-checkin, and bulk clear
    UELAttendance.markAllPresent(cls, 'buoi_2', '07:30:00');
    // Toggle K269990002 from P -> L, add note & bonus
    UELAttendance.toggleManualAttendance(cls, 'buoi_2', 'K269990002', 'L', '07:45:00');
    UELAttendance.setAttendanceNote(cls, 'buoi_2', 'K269990002', '  Xe hỏng lốp  ', '07:45:30');
    UELAttendance.setSessionBonus(cls, 'buoi_2', 'K269990001', '0,2'); // 1.5 + 0.2 = 1.7
    // Toggle K269990004 P -> P (deletes record so student becomes NONE/unchecked in buoi_2!)
    const toggledOff = UELAttendance.toggleManualAttendance(cls, 'buoi_2', 'K269990004', 'P', '07:46:00');
    assert.equal(toggledOff, null);

    // Session 3: setAttendanceNote on unchecked student auto-creates P MANUAL record; test clear on Session 4
    UELAttendance.setAttendanceNote(cls, 'buoi_3', 'K269990001', 'Làm bài tập nhóm xuất sắc', '08:00:00');
    UELAttendance.setSessionBonus(cls, 'buoi_3', 'K269990001', '0,1'); // 1.5 + 0.2 + 0.1 = 1.8 (tests float precision!)
    UELAttendance.markAllPresent(cls, 'buoi_4', '07:30:00');
    UELAttendance.clearSessionAttendance(cls, 'buoi_4');
    assert.equal(UELStats.computeSessionStats(cls, 'buoi_4').hasData, false);

    // 6. Verify filterStudents across statuses and Vietnamese diacritics
    assert.equal(UELStats.filterStudents(cls, { sessionId: 'buoi_2', statusFilter: 'NONE', viewMode: 'session' }).length, 1);
    assert.equal(UELStats.filterStudents(cls, { sessionId: 'buoi_2', statusFilter: 'L', viewMode: 'session' }).length, 1);
    assert.equal(UELStats.filterStudents(cls, { sessionId: 'buoi_2', statusFilter: 'P', viewMode: 'session' }).length, 63);
    assert.equal(UELStats.filterStudents(cls, { sessionId: 'buoi_2', statusFilter: 'L', viewMode: 'matrix' }).length, 65);
    assert.deepEqual(
      UELStats.filterStudents(cls, { searchQuery: 'phan hoài khánh mai' }).map(s => s.mssv),
      ['K269990001']
    );
    assert.deepEqual(
      UELStats.filterStudents(cls, { searchQuery: 'nguyen khanh nguyen' }).map(s => s.mssv),
      ['K269990063']
    );

    // 7. Compute course matrix with stats-engine.js and cross-check 1-for-1 against excel-export.js!
    const exportSettings = { qrRotateSec: 10, qrFillSec: 60, allowUnknownCheckin: true };
    const matrix = UELStats.computeCourseMatrix(cls);
    const exportRows = UELExcelExport.buildAttendanceExportRows(cls, exportSettings);

    assert.equal(matrix.rows.length, 65);
    assert.equal(exportRows.length, 8 + 65);

    const sessionCount = cls.sessions.length; // 12
    const colCountP = 6 + sessionCount;
    const colCountL = colCountP + 1;
    const colCountE = colCountP + 2;
    const colCountA = colCountP + 3;
    const colTotalBonus = colCountP + 4;
    const colScore10 = colCountP + 5;
    const colNotes = colCountP + 6;

    const statusToLabel = UELExcelExport.STATUS_EXPORT_LABELS;

    for (let i = 0; i < cls.students.length; i++) {
      const statRow = matrix.rows[i];
      const xlRow = exportRows[8 + i];

      assert.equal(xlRow[0], statRow.stt, `STT mismatch at index ${i}`);
      assert.equal(xlRow[1], statRow.mssv, `MSSV mismatch at index ${i}`);
      assert.equal(xlRow[colCountP], statRow.countP, `countP mismatch for ${statRow.mssv}`);
      assert.equal(xlRow[colCountL], statRow.countL, `countL mismatch for ${statRow.mssv}`);
      assert.equal(xlRow[colCountE], statRow.countE, `countE mismatch for ${statRow.mssv}`);
      assert.equal(xlRow[colCountA], statRow.countA, `countA mismatch for ${statRow.mssv}`);
      assert.equal(xlRow[colTotalBonus], statRow.totalBonus, `totalBonus mismatch for ${statRow.mssv}`);
      assert.equal(xlRow[colScore10], statRow.scoreNumber, `scoreNumber mismatch for ${statRow.mssv}`);
      assert.equal(xlRow[colScore10].toFixed(1), statRow.score10, `score10 string mismatch for ${statRow.mssv}`);
      assert.equal(xlRow[colNotes], statRow.notes.join('; '), `notes mismatch for ${statRow.mssv}`);

      // Verify every individual session cell label matches statRow.cells[s].status
      for (let s = 0; s < sessionCount; s++) {
        const stCode = statRow.cells[s].status;
        const expectedLabel = stCode ? statusToLabel[stCode] : '';
        assert.equal(xlRow[6 + s], expectedLabel, `Session ${s + 1} cell mismatch for ${statRow.mssv}`);
      }
    }

    // Spot-check key student calculations
    // K269990001: P in buoi_1, P in buoi_2, P in buoi_3 -> 3P, 0L, 0E, 0A -> score 10, bonus 1.5 + 0.2 + 0.1 = 1.8
    assert.equal(matrix.rows[0].mssv, 'K269990001');
    assert.equal(matrix.rows[0].totalBonus, 1.8);
    assert.equal(matrix.rows[0].scoreNumber, 10);

    // K269990002: L in buoi_1, L in buoi_2 -> 0P, 2L, 0E, 0A -> score 10 - 0.6 = 9.4, bonus 0.75
    assert.equal(matrix.rows[1].mssv, 'K269990002');
    assert.equal(matrix.rows[1].countL, 2);
    assert.equal(matrix.rows[1].score10, '9.4');
    assert.equal(matrix.rows[1].totalBonus, 0.75);

    // 8. Generate .xlsx bytes via excel-export.js + xlsx-writer.js and parse back with import-parser.js!
    const exportedAt = '28/11/2026, 10:00:00';
    const expectedSheets = UELExcelExport.buildExportSheets(cls, exportSettings, exportedAt);
    const xlsxBytes = UELExcelExport.buildClassWorkbookBytes(cls, exportSettings, UELXlsx, exportedAt);
    assert.ok(xlsxBytes instanceof Uint8Array);
    assert.ok(xlsxBytes.byteLength > 1024);

    const roundTripSheets = await UELImport.sheetsFromXlsxBuffer(xlsxBytes);
    assert.equal(roundTripSheets.length, 2);
    assert.equal(roundTripSheets[0].name, 'DiemDanh');
    assert.equal(roundTripSheets[1].name, 'CauHinh');

    for (let s = 0; s < expectedSheets.length; s++) {
      const expRows = expectedSheets[s].rows;
      const actRows = roundTripSheets[s].rows;
      assert.equal(actRows.length, expRows.length, `Sheet ${expectedSheets[s].name} row count mismatch`);
      for (let r = 0; r < expRows.length; r++) {
        assert.deepEqual(
          normalizeRowForRoundTrip(actRows[r]),
          normalizeRowForRoundTrip(expRows[r]),
          `Round-trip cell mismatch in sheet ${expectedSheets[s].name} row ${r}`
        );
      }
    }

    // Re-importing the exported .xlsx workbook recovers all 65 students & class metadata!
    const reimportedFromXlsx = UELImport.parseClassSheets(roundTripSheets, UELExcelExport.sanitizeExportFileName(cls.classCode, '2026-11-28') + '.xlsx');
    assert.equal(reimportedFromXlsx.ok, true);
    assert.equal(reimportedFromXlsx.sheetName, 'DiemDanh');
    assert.equal(reimportedFromXlsx.cls.students.length, 65);
    assert.equal(reimportedFromXlsx.cls.classCode, '262BMA204505');
    assert.equal(reimportedFromXlsx.cls.students[64].mssv, 'K264099999');
    assert.equal(reimportedFromXlsx.cls.students[64].fullName, 'Đỗ Hoàng Phúc');

    // CSV export round-trip check
    const csvExportText = UELExcelExport.buildCsvContent(exportRows);
    assert.ok(csvExportText.startsWith('\uFEFF'));
    const csvReimported = UELImport.parseClassSheets(UELImport.sheetsFromText(csvExportText, 'export.csv'), 'export.csv');
    assert.equal(csvReimported.ok, true);
    assert.equal(csvReimported.cls.students.length, 65);
  });
});

describe('Browser <script> VM Global Mode & index.html Script Wiring', () => {
  it('verifies index.html loads all 8 scripts in the exact dependency order and all files exist', () => {
    const html = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
    const scriptRegex = /<script\s+src="([^"]+)"\s*><\/script>/gi;
    const foundScripts = [];
    let match;
    while ((match = scriptRegex.exec(html)) !== null) {
      foundScripts.push(match[1]);
    }

    const expectedOrder = [
      'qr-generator.js',
      'qr-token.js',
      'import-parser.js',
      'xlsx-writer.js',
      'attendance-core.js',
      'stats-engine.js',
      'excel-export.js',
      'app.js'
    ];
    assert.deepEqual(foundScripts, expectedOrder);

    for (const relFile of expectedOrder) {
      assert.equal(fs.existsSync(path.join(ROOT_DIR, relFile)), true, `Missing script file: ${relFile}`);
    }
  });

  it('loads all scripts in a simulated browser vm context (without CommonJS module) and boots app.js cleanly', () => {
    const consoleErrors = [];
    const domListeners = {};

    const mockElement = () => ({
      style: {},
      classList: { add() {}, remove() {}, toggle() {} },
      addEventListener() {},
      querySelectorAll() { return []; },
      querySelector() { return null; },
      appendChild() {},
      remove() {},
      close() {},
      showModal() {},
      setAttribute() {},
      getAttribute() { return ''; },
      textContent: '',
      innerHTML: '',
      value: '',
      checked: false,
      disabled: false
    });

    const sandbox = {
      console: {
        log() {},
        warn() {},
        error(...args) { consoleErrors.push(args.join(' ')); }
      },
      TextEncoder,
      TextDecoder,
      Uint8Array,
      Uint32Array,
      ArrayBuffer,
      DataView,
      URLSearchParams,
      Date,
      Math,
      JSON,
      Promise,
      setTimeout() { return 1; },
      clearTimeout() {},
      setInterval() { return 1; },
      clearInterval() {},
      localStorage: {
        _store: Object.create(null),
        getItem(k) { return Object.prototype.hasOwnProperty.call(this._store, k) ? this._store[k] : null; },
        setItem(k, v) { this._store[k] = String(v); }
      },
      location: {
        protocol: 'file:',
        href: 'file:///d:/Diemdanh/index.html',
        origin: 'null',
        pathname: '/d:/Diemdanh/index.html',
        search: ''
      },
      document: {
        activeElement: null,
        body: mockElement(),
        addEventListener(event, handler) {
          domListeners[event] = handler;
        },
        getElementById() { return mockElement(); },
        querySelectorAll() { return []; },
        createElement() { return mockElement(); }
      }
    };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    sandbox.window.addEventListener = function () {};

    const scriptsInOrder = [
      'qr-generator.js',
      'qr-token.js',
      'import-parser.js',
      'xlsx-writer.js',
      'attendance-core.js',
      'stats-engine.js',
      'excel-export.js',
      'app.js'
    ];

    vm.createContext(sandbox);
    for (const file of scriptsInOrder) {
      const code = fs.readFileSync(path.join(ROOT_DIR, file), 'utf8');
      vm.runInContext(code, sandbox, { filename: file });
    }

    // Ensure CommonJS did not leak into sandbox and all browser globals are attached
    assert.equal(typeof sandbox.module, 'undefined');
    assert.equal(typeof sandbox.window.FastQR, 'object');
    assert.equal(typeof sandbox.window.UELToken, 'object');
    assert.equal(typeof sandbox.window.UELImport, 'object');
    assert.equal(typeof sandbox.window.UELXlsx, 'object');
    assert.equal(typeof sandbox.window.UELAttendance, 'object');
    assert.equal(typeof sandbox.window.UELStats, 'object');
    assert.equal(typeof sandbox.window.UELExcelExport, 'object');
    assert.deepEqual(consoleErrors, [], `Unexpected console.error during script evaluation: ${consoleErrors.join('; ')}`);

    // Trigger DOMContentLoaded to verify app.js initializes default class state and renders without throwing
    assert.equal(typeof domListeners.DOMContentLoaded, 'function');
    domListeners.DOMContentLoaded();
    assert.deepEqual(consoleErrors, []);

    const savedStateRaw = sandbox.localStorage.getItem('uel_smart_attend_v1');
    assert.ok(savedStateRaw, 'Expected app.js startup to persist default class into localStorage');
    const savedState = JSON.parse(savedStateRaw);
    assert.equal(savedState.classes.length, 1);
    assert.equal(savedState.classes[0].students.length, 64);
    assert.equal(savedState.classes[0].classCode, '262BMA204505');

    // Smoke-test cross-global collaboration inside the VM
    const vmWorkbookBytes = sandbox.window.UELExcelExport.buildClassWorkbookBytes(
      savedState.classes[0],
      { qrRotateSec: savedState.qrRotateSec, qrFillSec: savedState.qrFillSec }
    );
    assert.ok(vmWorkbookBytes instanceof Uint8Array && vmWorkbookBytes.byteLength > 500);
  });

  it('verifies app.js event wiring preserves saveState, BroadcastChannel, lastHighlightedMssv, matrix rendering, and Excel download', async () => {
    const elements = Object.create(null);
    const docListeners = Object.create(null);
    const broadcastMessages = [];
    let downloadedWorkbook = null;

    function getEl(id) {
      if (!elements[id]) {
        const listeners = Object.create(null);
        elements[id] = {
          id,
          style: {},
          value: '',
          checked: false,
          disabled: false,
          textContent: '',
          innerHTML: '',
          classList: {
            _set: new Set(),
            add(c) { this._set.add(c); },
            remove(c) { this._set.delete(c); },
            toggle(c, force) {
              if (force === undefined) {
                if (this._set.has(c)) this._set.delete(c); else this._set.add(c);
              } else if (force) {
                this._set.add(c);
              } else {
                this._set.delete(c);
              }
            }
          },
          addEventListener(ev, fn) { listeners[ev] = fn; },
          dispatch(ev, payload) { if (listeners[ev]) return listeners[ev](payload || { preventDefault() {}, target: elements[id] }); },
          querySelectorAll() { return []; },
          querySelector() { return null; },
          appendChild() {},
          remove() {},
          close() { this.open = false; },
          showModal() { this.open = true; },
          getAttribute() { return ''; }
        };
      }
      return elements[id];
    }

    const sandbox = {
      console: { log() {}, warn() {}, error(msg) { throw new Error('Console error: ' + msg); } },
      BroadcastChannel: function (name) {
        this.name = name;
        this.onmessage = null;
        this.postMessage = (msg) => { broadcastMessages.push(msg); };
      },
      TextEncoder,
      TextDecoder,
      Uint8Array,
      Uint32Array,
      ArrayBuffer,
      DataView,
      URLSearchParams,
      Date,
      Math,
      JSON,
      Promise,
      setTimeout() { return 1; },
      clearTimeout() {},
      setInterval() { return 1; },
      clearInterval() {},
      localStorage: {
        _store: Object.create(null),
        getItem(k) { return Object.prototype.hasOwnProperty.call(this._store, k) ? this._store[k] : null; },
        setItem(k, v) { this._store[k] = String(v); }
      },
      location: {
        protocol: 'file:',
        href: 'file:///d:/Diemdanh/index.html',
        origin: 'null',
        pathname: '/d:/Diemdanh/index.html',
        search: ''
      },
      document: {
        activeElement: null,
        body: getEl('body'),
        addEventListener(ev, fn) { docListeners[ev] = fn; },
        getElementById(id) { return getEl(id); },
        querySelectorAll() { return []; },
        createElement(tag) { return getEl('created_' + tag); }
      }
    };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    sandbox.window.addEventListener = function () {};

    const scriptsInOrder = [
      'qr-generator.js',
      'qr-token.js',
      'import-parser.js',
      'xlsx-writer.js',
      'attendance-core.js',
      'stats-engine.js',
      'excel-export.js',
      'app.js'
    ];

    vm.createContext(sandbox);
    for (const file of scriptsInOrder) {
      vm.runInContext(fs.readFileSync(path.join(ROOT_DIR, file), 'utf8'), sandbox, { filename: file });
    }

    // Intercept UELXlsx.downloadWorkbook to verify exportAttendanceToExcel passes valid sheets
    sandbox.window.UELXlsx.downloadWorkbook = function (sheets, fileName) {
      downloadedWorkbook = { sheets, fileName };
    };

    await docListeners.DOMContentLoaded();

    // 1) Simulate QR checkin via quickSimulateForm -> verifies recordStudentCheckin wrapper side effects
    getEl('qrStatusModeSelect').value = 'L';
    getEl('simMssvInput').value = 'k269990001';
    getEl('simNameInput').value = 'Phan Hoài Khánh Mai';
    getEl('quickSimulateForm').dispatch('submit', { preventDefault() {} });

    assert.equal(broadcastMessages.length, 1);
    assert.equal(broadcastMessages[0].type, 'CHECKIN_SUCCESS');
    assert.equal(broadcastMessages[0].student.mssv, 'K269990001');
    assert.equal(broadcastMessages[0].record.status, 'L');
    assert.equal(getEl('statLateCount').textContent, 1);
    assert.match(getEl('attendanceTableBody').innerHTML, /highlight-checkin/);

    // 2) Bulk mark remaining absent -> verifies Attendance.markRemainingAbsent + Stats.computeSessionStats DOM update
    getEl('btnMarkRemainingAbsent').dispatch('click');
    assert.equal(getEl('statLateCount').textContent, 1);
    assert.equal(getEl('statAbsentCount').textContent, 63);

    // 3) Switch to Matrix view -> verifies Stats.computeStudentCourseSummary rendering (9.7 for 1L, 9.0 for 1A)
    getEl('tabViewMatrix').dispatch('click');
    assert.match(getEl('attendanceTableBody').innerHTML, />9\.7</);
    assert.match(getEl('attendanceTableBody').innerHTML, />9\.0</);

    // 4) Trigger Excel export -> verifies ExcelExport.buildExportSheets + UELXlsx.downloadWorkbook
    getEl('btnExportExcel').dispatch('click');
    assert.ok(downloadedWorkbook);
    assert.match(downloadedWorkbook.fileName, /^DiemDanh_262BMA204505_\d{4}-\d{2}-\d{2}\.xlsx$/);
    assert.equal(downloadedWorkbook.sheets.length, 2);
    assert.equal(downloadedWorkbook.sheets[0].name, 'DiemDanh');
    assert.equal(downloadedWorkbook.sheets[0].rows.length, 8 + 64);
    assert.equal(downloadedWorkbook.sheets[1].name, 'CauHinh');
  });
});
