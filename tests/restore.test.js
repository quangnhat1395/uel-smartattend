'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Attendance = require('../attendance-core.js');
const Excel = require('../excel-export.js');
const Import = require('../import-parser.js');

const rec = (status, note) => ({ status, time: '07:30:00', method: 'QR', token: 'ABC123', note: note || '' });

function makeClass() {
  return {
    id: 'class_T1', classCode: 'T1', courseName: 'Môn thử',
    students: [
      { stt: 1, mssv: 'K269990001', firstName: 'Nguyễn Văn', lastName: 'An', fullName: 'Nguyễn Văn An', dob: '01/02/2006' },
      { stt: 2, mssv: 'K269990002', firstName: 'Trần Thị', lastName: 'Bình', fullName: 'Trần Thị Bình', dob: '03/04/2006' },
      { stt: 3, mssv: 'K269990003', firstName: 'Lê', lastName: 'Chi', fullName: 'Lê Chi', dob: '' }
    ],
    sessions: [
      { id: 'buoi_1', index: 1, title: 'Buổi 1', date: '14/12/2026' },
      { id: 'buoi_2', index: 2, title: 'Buổi 2', date: '21/12/2026' }
    ],
    attendance: { buoi_1: { K269990001: rec('P', 'Phát biểu; tốt'), K269990002: rec('A') } },
    bonus: { buoi_1: { K269990001: 1.5 } }
  };
}

async function roundTrip(cls) {
  const bytes = Excel.buildClassWorkbookBytes(cls, {});
  const res = Attendance.parseAttendanceExport(await Import.sheetsFromXlsxBuffer(bytes));
  assert.equal(res.ok, true);
  return res.src;
}

describe('Khôi phục điểm danh từ file Excel đã xuất', () => {
  it('lấy lại trạng thái, ghi chú, điểm cộng, ngày sinh; giữ nguyên buổi đang có', async () => {
    const original = makeClass();
    const src = await roundTrip(original);
    const damaged = makeClass();
    damaged.students.forEach((s) => { s.dob = ''; });
    damaged.attendance = { buoi_2: { K269990003: rec('L') } };
    damaged.bonus = { buoi_2: { K269990003: 2 } };

    const before = JSON.stringify(damaged);
    const plan = Attendance.restoreMissingAttendance(damaged, src, true);
    assert.equal(JSON.stringify(damaged), before, 'xem trước không được đổi dữ liệu');
    assert.deepEqual([plan.records, plan.bonus, plan.dobs], [2, 1, 2]);

    Attendance.restoreMissingAttendance(damaged, src, false);
    assert.equal(damaged.attendance.buoi_1.K269990001.status, 'P');
    assert.equal(damaged.attendance.buoi_1.K269990001.note, 'Phát biểu; tốt');
    assert.equal(damaged.attendance.buoi_1.K269990002.status, 'A');
    assert.equal(damaged.attendance.buoi_1.K269990003, undefined);
    assert.equal(damaged.bonus.buoi_1.K269990001, 1.5);
    assert.equal(damaged.students[0].dob, '01/02/2006');
    assert.deepEqual(damaged.attendance.buoi_2, { K269990003: rec('L') });
    assert.deepEqual(damaged.bonus.buoi_2, { K269990003: 2 });

    const again = Attendance.restoreMissingAttendance(damaged, src, false);
    assert.deepEqual([again.records, again.bonus, again.dobs, again.kept], [0, 0, 0, 2]);
  });

  it('không ghi đè kết quả giảng viên đã sửa', async () => {
    const src = await roundTrip(makeClass());
    const cls = makeClass();
    cls.attendance.buoi_1.K269990001 = rec('E', 'có đơn');
    cls.bonus.buoi_1.K269990001 = 0;
    Attendance.restoreMissingAttendance(cls, src, false);
    assert.equal(cls.attendance.buoi_1.K269990001.status, 'E');
    assert.equal(cls.bonus.buoi_1.K269990001, 0);
  });

  it('file gộp nhiều buổi: tách đúng ghi chú, không đoán điểm cộng', async () => {
    const full = makeClass();
    full.attendance.buoi_2 = { K269990001: rec('L', 'kẹt xe') };
    const src = await roundTrip(full);
    assert.equal(src.bonusSkipped, true);
    const cls = makeClass();
    cls.attendance = {};
    cls.bonus = {};
    const res = Attendance.restoreMissingAttendance(cls, src, false);
    assert.equal(res.records, 3);
    assert.equal(res.bonus, 0);
    assert.equal(cls.attendance.buoi_1.K269990001.note, 'Phát biểu; tốt');
    assert.equal(cls.attendance.buoi_2.K269990001.note, 'kẹt xe');
  });

  it('khớp buổi theo ngày; báo buổi và SV không có trong lớp', async () => {
    const src = await roundTrip(makeClass());
    const cls = makeClass();
    cls.attendance = {};
    cls.students.splice(1, 1);
    cls.sessions = [{ id: 'x', title: 'Buổi 5', date: '14/12/2026' }];
    let res = Attendance.restoreMissingAttendance(cls, src, false);
    assert.equal(cls.attendance.x.K269990001.status, 'P');
    assert.deepEqual(res.notInClass, ['K269990002']);
    cls.sessions = [{ id: 'y', title: 'Buổi 1', date: '15/12/2026' }];
    res = Attendance.restoreMissingAttendance(cls, src, false);
    assert.deepEqual(res.unmatchedSessions, ['Buổi 1 (14/12/2026)']);
    assert.equal(res.records, 0);
  });

  it('từ chối file không phải do phần mềm xuất', () => {
    assert.equal(Attendance.parseAttendanceExport([{ name: 'S', rows: [['STT', 'MSSV'], ['1', 'K1']] }]).ok, false);
    assert.equal(Attendance.parseAttendanceExport(null).ok, false);
  });
});
