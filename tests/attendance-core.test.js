'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const Attendance = require('../attendance-core.js');

function makeSampleClass() {
  return Attendance.normalizeClassRecord({
    id: 'class_bma2045',
    classCode: '262BMA2045',
    courseName: 'Nhập môn phân tích dữ liệu',
    startDate: '04/03/2026',
    endDate: '25/03/2026',
    dayOfWeek: 'Thứ 4',
    rawScheduleLine: 'Thứ 4, Tiết 1->3, A.301',
    students: [
      {
        stt: 1,
        mssv: 'K244141001',
        classSv: 'K24414',
        firstName: 'Nguyễn Văn',
        lastName: 'Đặng',
        fullName: 'Nguyễn Văn Đặng',
        dob: '12/05/2006'
      },
      {
        stt: 2,
        mssv: 'K244141002',
        classSv: 'K24414',
        firstName: 'Trần Thị Như',
        lastName: 'Ý',
        fullName: 'Trần Thị Như Ý',
        dob: '20/11/2006'
      },
      {
        stt: 3,
        mssv: 'K244141003',
        classSv: 'K24414',
        firstName: 'Lê Hoàng',
        lastName: 'Đạt',
        fullName: 'Lê Hoàng Đạt',
        dob: '01/01/2006'
      }
    ],
    attendance: {},
    bonus: {}
  });
}

describe('UMD module loading', () => {
  it('exposes all expected functions in CommonJS and browser <script> vm mode', () => {
    const expectedKeys = [
      'normalizeVi',
      'parseBonus',
      'formatBonus',
      'parseDdMmYyyy',
      'formatDdMmYyyy',
      'generateWeeklySessions',
      'normalizeClassRecord',
      'namesMatch',
      'recordStudentCheckin',
      'toggleManualAttendance',
      'setAttendanceNote',
      'setSessionBonus',
      'markRemainingAbsent',
      'markAllPresent',
      'clearSessionAttendance',
      'addStudentToClass',
      'parseAttendanceExport',
      'restoreMissingAttendance'
    ];
    for (const key of expectedKeys) {
      assert.equal(typeof Attendance[key], 'function', `Expected ${key} to be exported`);
    }

    const src = fs.readFileSync(path.join(__dirname, '..', 'attendance-core.js'), 'utf8');
    const sandbox = { window: {} };
    sandbox.self = sandbox.window;
    vm.runInNewContext(src, sandbox);
    assert.ok(sandbox.window.UELAttendance);
    for (const key of expectedKeys) {
      assert.equal(typeof sandbox.window.UELAttendance[key], 'function');
    }
  });
});

describe('normalizeVi', () => {
  it('strips Vietnamese accents, converts Đ/đ to d, collapses spaces, and lowercases', () => {
    assert.equal(Attendance.normalizeVi('  Đặng   Thị   Như   Ý  '), 'dang thi nhu y');
    assert.equal(Attendance.normalizeVi('NGUYỄN ĐỨC ĐẠT\t\nK24'), 'nguyen duc dat k24');
    // NFD pre-decomposed input
    assert.equal(Attendance.normalizeVi('Đô\u0303 Minh Quân'.normalize('NFD')), 'do minh quan');
  });

  it('handles null, undefined, empty string, and numbers safely', () => {
    assert.equal(Attendance.normalizeVi(null), '');
    assert.equal(Attendance.normalizeVi(undefined), '');
    assert.equal(Attendance.normalizeVi('   '), '');
    assert.equal(Attendance.normalizeVi(2026), '2026');
  });
});

describe('parseBonus and formatBonus', () => {
  it('parses numbers, comma decimals, rounds to 2 decimals, and clamps to [0, 10]', () => {
    assert.equal(Attendance.parseBonus(0), 0);
    assert.equal(Attendance.parseBonus('0'), 0);
    assert.equal(Attendance.parseBonus('1,5'), 1.5);
    assert.equal(Attendance.parseBonus('  2,346 '), 2.35);
    assert.equal(Attendance.parseBonus(10), 10);
    assert.equal(Attendance.parseBonus(15.5), 10);
    assert.equal(Attendance.parseBonus('-3,5'), 0);
  });

  it('returns null from parseBonus for empty or non-finite inputs', () => {
    assert.equal(Attendance.parseBonus(null), null);
    assert.equal(Attendance.parseBonus(undefined), null);
    assert.equal(Attendance.parseBonus(''), null);
    assert.equal(Attendance.parseBonus('   '), null);
    assert.equal(Attendance.parseBonus('abc'), null);
    assert.equal(Attendance.parseBonus(NaN), null);
    assert.equal(Attendance.parseBonus(Infinity), null);
    assert.equal(Attendance.parseBonus(-Infinity), null);
  });

  it('formats finite bonus numbers cleanly and returns empty string for invalid inputs', () => {
    assert.equal(Attendance.formatBonus(0), '0');
    assert.equal(Attendance.formatBonus(1.5), '1.5');
    assert.equal(Attendance.formatBonus(2.346), '2.35');
    assert.equal(Attendance.formatBonus('3.20'), '3.2');
    assert.equal(Attendance.formatBonus(null), '');
    assert.equal(Attendance.formatBonus(undefined), '');
    assert.equal(Attendance.formatBonus(''), '');
    assert.equal(Attendance.formatBonus('   '), '');
    assert.equal(Attendance.formatBonus(NaN), '');
    assert.equal(Attendance.formatBonus(Infinity), '');
  });
});

describe('parseDdMmYyyy and formatDdMmYyyy', () => {
  it('parses valid DD/MM/YYYY and D-M-YYYY dates and formats back to DD/MM/YYYY', () => {
    const d1 = Attendance.parseDdMmYyyy('04/03/2026');
    assert.ok(d1 instanceof Date);
    assert.equal(Attendance.formatDdMmYyyy(d1), '04/03/2026');

    const d2 = Attendance.parseDdMmYyyy('5-9-2026');
    assert.ok(d2 instanceof Date);
    assert.equal(Attendance.formatDdMmYyyy(d2), '05/09/2026');

    // Valid leap year date
    const leap = Attendance.parseDdMmYyyy('29/02/2024');
    assert.ok(leap instanceof Date);
    assert.equal(Attendance.formatDdMmYyyy(leap), '29/02/2024');
  });

  it('rejects invalid calendar dates and malformed strings', () => {
    assert.equal(Attendance.parseDdMmYyyy('31/02/2026'), null);
    assert.equal(Attendance.parseDdMmYyyy('29/02/2026'), null); // 2026 is not leap year
    assert.equal(Attendance.parseDdMmYyyy('31/04/2026'), null);
    assert.equal(Attendance.parseDdMmYyyy('00/05/2026'), null);
    assert.equal(Attendance.parseDdMmYyyy('15/13/2026'), null);
    assert.equal(Attendance.parseDdMmYyyy('15/00/2026'), null);
    assert.equal(Attendance.parseDdMmYyyy('2026-03-04'), null);
    assert.equal(Attendance.parseDdMmYyyy(''), null);
    assert.equal(Attendance.parseDdMmYyyy(null), null);
    assert.equal(Attendance.formatDdMmYyyy(null), '');
    assert.equal(Attendance.formatDdMmYyyy(new Date('invalid')), '');
  });
});

describe('generateWeeklySessions', () => {
  it('generates weekly sessions between startStr and endStr with defaults', () => {
    const sessions = Attendance.generateWeeklySessions('04/03/2026', '25/03/2026');
    assert.equal(sessions.length, 4);
    assert.deepEqual(
      sessions.map(s => ({ id: s.id, index: s.index, title: s.title, date: s.date, dayOfWeek: s.dayOfWeek, note: s.note })),
      [
        { id: 'buoi_1', index: 1, title: 'Buổi 1', date: '04/03/2026', dayOfWeek: 'Thứ 4', note: '' },
        { id: 'buoi_2', index: 2, title: 'Buổi 2', date: '11/03/2026', dayOfWeek: 'Thứ 4', note: '' },
        { id: 'buoi_3', index: 3, title: 'Buổi 3', date: '18/03/2026', dayOfWeek: 'Thứ 4', note: '' },
        { id: 'buoi_4', index: 4, title: 'Buổi 4', date: '25/03/2026', dayOfWeek: 'Thứ 4', note: '' }
      ]
    );
  });

  it('caps generated weekly sessions at maximum 25', () => {
    const sessions = Attendance.generateWeeklySessions('01/01/2026', '31/12/2027', 'Thứ 5', 'Tiết 4->6, B1.202');
    assert.equal(sessions.length, 25);
    assert.equal(sessions[0].id, 'buoi_1');
    assert.equal(sessions[24].id, 'buoi_25');
    assert.equal(sessions[0].dayOfWeek, 'Thứ 5');
    assert.equal(sessions[0].note, 'Tiết 4->6, B1.202');
  });

  it('falls back to 10 Tuần sessions when dates are missing, invalid, or end < start', () => {
    const missing = Attendance.generateWeeklySessions('', '', 'Thứ 2', 'Phòng A');
    assert.equal(missing.length, 10);
    assert.equal(missing[0].date, 'Tuần 1');
    assert.equal(missing[9].date, 'Tuần 10');
    assert.equal(missing[0].dayOfWeek, 'Thứ 2');
    assert.equal(missing[0].note, 'Phòng A');

    const invalid = Attendance.generateWeeklySessions('31/02/2026', '30/05/2026');
    assert.equal(invalid.length, 10);
    assert.equal(invalid[0].dayOfWeek, 'Thứ 4');

    const inverted = Attendance.generateWeeklySessions('25/03/2026', '04/03/2026');
    assert.equal(inverted.length, 10);
    assert.equal(inverted[0].date, 'Tuần 1');
  });
});

describe('normalizeClassRecord', () => {
  it('returns null for non-object or null inputs', () => {
    assert.equal(Attendance.normalizeClassRecord(null), null);
    assert.equal(Attendance.normalizeClassRecord(undefined), null);
    assert.equal(Attendance.normalizeClassRecord('not-an-object'), null);
    assert.equal(Attendance.normalizeClassRecord([]), null);
  });

  it('normalizes students, sessions, attendance, bonus, names, mssv, and stt', () => {
    const cls = Attendance.normalizeClassRecord({
      id: 'c1',
      startDate: '04/03/2026',
      endDate: '11/03/2026',
      students: [
        { stt: '5', mssv: ' k244141099 ', fullName: '  Phạm   Đức   Thắng  ' },
        { stt: 'bad', mssv: 'k244141100', firstName: 'Lê', lastName: '' },
        { stt: 3, mssv: 'K244141101', fullName: 'Minh' }
      ]
    });

    assert.ok(cls);
    assert.equal(cls.sessions.length, 2);
    assert.deepEqual(cls.attendance, {});
    assert.deepEqual(cls.bonus, {});

    assert.equal(cls.students[0].stt, 5);
    assert.equal(cls.students[0].mssv, 'K244141099');
    assert.equal(cls.students[0].fullName, 'Phạm Đức Thắng');
    assert.equal(cls.students[0].firstName, 'Phạm Đức');
    assert.equal(cls.students[0].lastName, 'Thắng');

    assert.equal(cls.students[1].stt, 0);
    assert.equal(cls.students[1].mssv, 'K244141100');
    assert.equal(cls.students[1].fullName, 'Lê');
    assert.equal(cls.students[1].firstName, '');
    assert.equal(cls.students[1].lastName, 'Lê');

    assert.equal(cls.students[2].firstName, '');
    assert.equal(cls.students[2].lastName, 'Minh');
  });
});

describe('namesMatch', () => {
  it('matches full name case- and accent-insensitively or lastName suffix', () => {
    const student = {
      fullName: 'Nguyễn Văn Đặng',
      firstName: 'Nguyễn Văn',
      lastName: 'Đặng'
    };
    assert.equal(Attendance.namesMatch(student, 'Nguyễn Văn Đặng'), true);
    assert.equal(Attendance.namesMatch(student, '  nguyen   van dang '), true);
    assert.equal(Attendance.namesMatch(student, 'Đặng'), true);
    assert.equal(Attendance.namesMatch(student, 'van dang'), true);
    assert.equal(Attendance.namesMatch(student, 'Nguyễn Văn An'), false);
    assert.equal(Attendance.namesMatch(student, ''), false);
  });

  it('does not match arbitrary input when student.lastName is empty', () => {
    const noLast = { fullName: 'Nguyễn Văn Đặng', lastName: '' };
    assert.equal(Attendance.namesMatch(noLast, 'nguyen van dang'), true);
    assert.equal(Attendance.namesMatch(noLast, 'dang'), false);
    assert.equal(Attendance.namesMatch(null, 'dang'), false);
  });
});

describe('recordStudentCheckin', () => {
  it('returns expected error codes for missing class, session, info, name mismatch, and unknown MSSV', () => {
    const cls1 = makeSampleClass();
    const cls2 = makeSampleClass();
    cls2.id = 'class_other';

    const noClass = Attendance.recordStudentCheckin([cls1, cls2], {
      classId: 'missing_class',
      sessionId: 'buoi_1',
      mssvRaw: 'K244141001',
      fullNameRaw: 'Nguyễn Văn Đặng'
    });
    assert.equal(noClass.ok, false);
    assert.equal(noClass.code, 'CLASS_NOT_FOUND');

    // Single-class fallback works even if classId does not match
    const singleFallbackNoSession = Attendance.recordStudentCheckin([cls1], {
      classId: 'different_id',
      sessionId: 'buoi_999',
      mssvRaw: 'K244141001',
      fullNameRaw: 'Nguyễn Văn Đặng'
    });
    assert.equal(singleFallbackNoSession.ok, false);
    assert.equal(singleFallbackNoSession.code, 'SESSION_NOT_FOUND');

    const missingInfo = Attendance.recordStudentCheckin([cls1], {
      classId: cls1.id,
      sessionId: 'buoi_1',
      mssvRaw: '   ',
      fullNameRaw: 'Nguyễn Văn Đặng'
    });
    assert.equal(missingInfo.ok, false);
    assert.equal(missingInfo.code, 'MISSING_INFO');

    const mismatch = Attendance.recordStudentCheckin([cls1], {
      classId: cls1.id,
      sessionId: 'buoi_1',
      mssvRaw: 'k244141001',
      fullNameRaw: 'Trần Văn Khác'
    });
    assert.equal(mismatch.ok, false);
    assert.equal(mismatch.code, 'NAME_MISMATCH');

    const notInList = Attendance.recordStudentCheckin([cls1], {
      classId: cls1.id,
      sessionId: 'buoi_1',
      mssvRaw: 'K249999999',
      fullNameRaw: 'Hoàng Minh Tuấn',
      allowUnknown: false
    });
    assert.equal(notInList.ok, false);
    assert.equal(notInList.code, 'NOT_IN_LIST');
  });

  it('supports dryRun without mutating class students, attendance, or bonus', () => {
    const cls = makeSampleClass();
    const dryExisting = Attendance.recordStudentCheckin([cls], {
      classId: cls.id,
      sessionId: 'buoi_1',
      mssvRaw: 'k244141001',
      fullNameRaw: 'Đặng',
      bonus: '2,5',
      dryRun: true
    });

    assert.equal(dryExisting.ok, true);
    assert.equal(dryExisting.dryRun, true);
    assert.equal(dryExisting.wouldAdd, false);
    assert.equal(dryExisting.alreadyChecked, false);
    assert.equal(dryExisting.record, null);
    assert.equal(dryExisting.bonus, null);
    assert.deepEqual(cls.attendance, {});
    assert.deepEqual(cls.bonus, {});

    const dryUnknown = Attendance.recordStudentCheckin([cls], {
      classId: cls.id,
      sessionId: 'buoi_1',
      mssvRaw: 'K249999999',
      fullNameRaw: 'Hoàng Minh Tuấn',
      allowUnknown: true,
      dryRun: true
    });
    assert.equal(dryUnknown.ok, true);
    assert.equal(dryUnknown.wouldAdd, true);
    assert.equal(cls.students.length, 3);
    assert.deepEqual(cls.attendance, {});
  });

  it('records checkin, bonus, re-checkin preservation, and allowUnknown student addition', () => {
    const cls = makeSampleClass();

    // First checkin with QR token, note, and comma bonus
    const first = Attendance.recordStudentCheckin(
      [cls],
      {
        classId: cls.id,
        sessionId: 'buoi_1',
        mssvRaw: 'k244141002',
        fullNameRaw: 'tran thi nhu y',
        status: 'L',
        method: 'QR',
        token: 'ABC234',
        note: 'Kẹt xe',
        bonus: '1,5'
      },
      { nowTimeStr: '07:35:10' }
    );

    assert.equal(first.ok, true);
    assert.equal(first.alreadyChecked, false);
    assert.equal(first.bonus, 1.5);
    assert.deepEqual(first.record, {
      status: 'L',
      time: '07:35:10',
      method: 'QR',
      token: 'ABC234',
      note: 'Kẹt xe'
    });

    // Re-checkin without note/token/bonus preserves existing note, token, and bonus; invalid status defaults to 'P'
    const second = Attendance.recordStudentCheckin(
      [cls],
      {
        classId: cls.id,
        sessionId: 'buoi_1',
        mssvRaw: 'K244141002',
        fullNameRaw: 'Ý',
        status: 'invalid_status',
        method: 'QR',
        token: '',
        note: '',
        bonus: ''
      },
      { nowTimeStr: '07:40:00' }
    );

    assert.equal(second.ok, true);
    assert.equal(second.alreadyChecked, true);
    assert.equal(second.bonus, 1.5);
    assert.deepEqual(second.record, {
      status: 'P',
      time: '07:40:00',
      method: 'QR',
      token: 'ABC234',
      note: 'Kẹt xe'
    });

    // Unknown student with allowUnknown: true
    const added = Attendance.recordStudentCheckin(
      [cls],
      {
        classId: cls.id,
        sessionId: 'buoi_1',
        mssvRaw: 'k249999999',
        fullNameRaw: '  Đỗ   Minh   Quân ',
        allowUnknown: true
      },
      { nowTimeStr: '07:42:00' }
    );

    assert.equal(added.ok, true);
    assert.equal(added.alreadyChecked, false);
    assert.equal(cls.students.length, 4);
    assert.deepEqual(added.student, {
      stt: 4,
      mssv: 'K249999999',
      classSv: 'Bổ sung',
      firstName: 'Đỗ Minh',
      lastName: 'Quân',
      fullName: 'Đỗ Minh Quân',
      dob: ''
    });
    assert.equal(added.record.note, 'SV ngoài danh sách Excel');
    assert.equal(added.bonus, undefined);
  });
});

describe('addStudentToClass (GV thêm SV ngoài danh sách)', () => {
  it('adds a student with the next STT and marks the chosen session', () => {
    const cls = makeSampleClass();
    const before = cls.students.length;
    const res = Attendance.addStudentToClass(cls, {
      mssv: ' k24 9999 001 ', fullName: '  trần   Thị Bé  ', classSv: '', sessionId: 'buoi_1', status: 'L'
    }, '09:15:00');
    assert.equal(res.ok, true);
    assert.equal(cls.students.length, before + 1);
    assert.deepEqual(res.student, {
      stt: before + 1, mssv: 'K249999001', classSv: 'Bổ sung',
      firstName: 'trần Thị', lastName: 'Bé', fullName: 'trần Thị Bé', dob: ''
    });
    assert.deepEqual(cls.attendance.buoi_1.K249999001, {
      status: 'L', time: '09:15:00', method: 'MANUAL', token: '', note: 'SV ngoài danh sách Excel (GV thêm)'
    });
  });

  it('adds without attendance when no status is given', () => {
    const cls = makeSampleClass();
    const res = Attendance.addStudentToClass(cls, { mssv: 'K249999002', fullName: 'Lê Văn C', classSv: 'K24406' });
    assert.equal(res.ok, true);
    assert.equal(res.record, null);
    assert.equal(res.student.classSv, 'K24406');
    assert.equal((cls.attendance.buoi_1 || {}).K249999002, undefined);
  });

  it('rejects duplicates, missing info and malformed MSSV', () => {
    const cls = makeSampleClass();
    const before = cls.students.length;
    assert.equal(Attendance.addStudentToClass(cls, { mssv: 'k244141001', fullName: 'Ai Đó' }).code, 'DUPLICATE');
    assert.equal(Attendance.addStudentToClass(cls, { mssv: 'K249999003', fullName: '' }).code, 'MISSING_INFO');
    assert.equal(Attendance.addStudentToClass(cls, { mssv: 'K24<script>', fullName: 'X Y' }).code, 'BAD_MSSV');
    assert.equal(Attendance.addStudentToClass(null, { mssv: 'K1', fullName: 'X' }).ok, false);
    assert.equal(cls.students.length, before);
  });
});

describe('manual and bulk session helpers', () => {
  it('toggles manual attendance preserving note and deletes when clicking same status', () => {
    const cls = makeSampleClass();

    const r1 = Attendance.toggleManualAttendance(cls, 'buoi_1', 'K244141001', 'P', '08:00:00');
    assert.deepEqual(r1, {
      status: 'P',
      time: '08:00:00',
      method: 'MANUAL',
      token: '',
      note: ''
    });

    Attendance.setAttendanceNote(cls, 'buoi_1', 'K244141001', '  Phát biểu tốt  ', '08:01:00');
    assert.equal(cls.attendance.buoi_1.K244141001.note, 'Phát biểu tốt');

    // Switch status P -> E preserves note
    const r2 = Attendance.toggleManualAttendance(cls, 'buoi_1', 'K244141001', 'E', '08:02:00');
    assert.equal(r2.status, 'E');
    assert.equal(r2.note, 'Phát biểu tốt');

    // Same status E -> deletes record and returns null
    const r3 = Attendance.toggleManualAttendance(cls, 'buoi_1', 'K244141001', 'E', '08:03:00');
    assert.equal(r3, null);
    assert.equal(cls.attendance.buoi_1.K244141001, undefined);
  });

  it('setAttendanceNote creates P MANUAL record when student has no prior attendance', () => {
    const cls = makeSampleClass();
    const rec = Attendance.setAttendanceNote(cls, 'buoi_1', 'K244141003', '  Xin về sớm 15p ', '08:10:00');
    assert.deepEqual(rec, {
      status: 'P',
      time: '08:10:00',
      method: 'MANUAL',
      token: '',
      note: 'Xin về sớm 15p'
    });
  });

  it('setSessionBonus sets parsed bonus and deletes entry when cleared or invalid', () => {
    const cls = makeSampleClass();
    assert.equal(Attendance.setSessionBonus(cls, 'buoi_1', 'K244141001', '2,75'), 2.75);
    assert.equal(cls.bonus.buoi_1.K244141001, 2.75);

    assert.equal(Attendance.setSessionBonus(cls, 'buoi_1', 'K244141001', ''), null);
    assert.equal('K244141001' in cls.bonus.buoi_1, false);
  });

  it('markRemainingAbsent, markAllPresent, and clearSessionAttendance work as expected', () => {
    const cls = makeSampleClass();

    // Mark 1 student late with a note first
    Attendance.toggleManualAttendance(cls, 'buoi_1', 'K244141001', 'L', '08:00:00');
    Attendance.setAttendanceNote(cls, 'buoi_1', 'K244141001', 'Đi xe buýt trễ', '08:00:00');

    // Remaining 2 students should be marked A
    const markedAbsent = Attendance.markRemainingAbsent(cls, 'buoi_1', '08:45:00');
    assert.equal(markedAbsent, 2);
    assert.equal(cls.attendance.buoi_1.K244141001.status, 'L');
    assert.equal(cls.attendance.buoi_1.K244141002.status, 'A');
    assert.equal(cls.attendance.buoi_1.K244141003.status, 'A');

    // Calling again marks 0
    assert.equal(Attendance.markRemainingAbsent(cls, 'buoi_1', '08:46:00'), 0);

    // markAllPresent marks all 3 as P while preserving K244141001's note
    const totalPresent = Attendance.markAllPresent(cls, 'buoi_1', '08:50:00');
    assert.equal(totalPresent, 3);
    assert.equal(cls.attendance.buoi_1.K244141001.status, 'P');
    assert.equal(cls.attendance.buoi_1.K244141001.note, 'Đi xe buýt trễ');
    assert.equal(cls.attendance.buoi_1.K244141002.status, 'P');
    assert.equal(cls.attendance.buoi_1.K244141003.status, 'P');

    // clearSessionAttendance clears only the target session
    Attendance.toggleManualAttendance(cls, 'buoi_2', 'K244141001', 'P', '08:00:00');
    Attendance.clearSessionAttendance(cls, 'buoi_1');
    assert.deepEqual(cls.attendance.buoi_1, {});
    assert.equal(cls.attendance.buoi_2.K244141001.status, 'P');
  });
});
