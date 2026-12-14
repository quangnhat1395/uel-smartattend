'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const Stats = require('../stats-engine.js');

function buildSampleClass() {
  return {
    id: 'cls_uel_01',
    classCode: '262_TOE101_01',
    courseName: 'Toán Kinh Tế',
    students: [
      { stt: 1, mssv: 'K244010001', fullName: 'Nguyễn Thành Đạt', firstName: 'Nguyễn Thành', lastName: 'Đạt' },
      { stt: 2, mssv: 'K244010002', fullName: 'Trần Hải Đăng', firstName: 'Trần Hải', lastName: 'Đăng' },
      { stt: 3, mssv: 'K244010003', fullName: 'Lê Như Ý', firstName: 'Lê Như', lastName: 'Ý' },
      { stt: 4, mssv: 'K244010004', fullName: 'Phạm Quốc Bảo', firstName: 'Phạm Quốc', lastName: 'Bảo' },
      { stt: 5, mssv: 'K244010005', fullName: 'Võ Thị Minh Châu', firstName: 'Võ Thị Minh', lastName: 'Châu' }
    ],
    sessions: [
      { id: 'buoi_1', index: 1, title: 'Buổi 1', date: '04/03/2026', dayOfWeek: 'Thứ 4' },
      { id: 'buoi_2', index: 2, title: 'Buổi 2', date: '11/03/2026', dayOfWeek: 'Thứ 4' },
      { id: 'buoi_3', index: 3, title: 'Buổi 3', date: '18/03/2026', dayOfWeek: 'Thứ 4' }
    ],
    attendance: {
      buoi_1: {
        K244010001: { status: 'P', time: '07:30:00', method: 'QR', note: '' },
        K244010002: { status: 'L', time: '07:50:00', method: 'QR', note: 'Kẹt xe' },
        K244010003: { status: 'E', time: '07:25:00', method: 'MANUAL', note: 'Xin phép ốm' },
        K244010004: { status: 'A', time: '09:00:00', method: 'MANUAL', note: 'Vắng không báo' }
        // K244010005 chưa điểm danh (NONE)
      },
      buoi_2: {
        K244010001: { status: 'P', time: '07:28:00', method: 'QR', note: 'Phát biểu tốt' },
        K244010002: { status: 'L', time: '07:45:00', method: 'QR', note: '' },
        K244010003: { status: 'P', time: '07:31:00', method: 'QR', note: '' },
        K244010004: { status: 'A', time: '09:00:00', method: 'MANUAL', note: '' },
        K244010005: { status: 'P', time: '07:32:00', method: 'QR', note: '' }
      },
      buoi_3: {}
    },
    bonus: {
      buoi_1: {
        K244010001: 0.1,
        K244010002: 0.5
      },
      buoi_2: {
        K244010001: 0.2,
        K244010003: 1.25,
        K244010004: null,
        K244010005: ''
      },
      buoi_3: {
        K244010001: '0.5',
        K244010002: NaN
      }
    }
  };
}

describe('stats-engine UMD & exports', () => {
  it('exports expected constants and functions in CommonJS', () => {
    assert.deepEqual(Stats.DEFAULT_SCORE_WEIGHTS, {
      maxScore: 10,
      minScore: 0,
      absentPenalty: 1.0,
      latePenalty: 0.3,
      excusedPenalty: 0.2
    });
    assert.equal(typeof Stats.normalizeVi, 'function');
    assert.equal(typeof Stats.computeSessionStats, 'function');
    assert.equal(typeof Stats.computeAttendanceScore, 'function');
    assert.equal(typeof Stats.filterStudents, 'function');
    assert.equal(typeof Stats.computeStudentCourseSummary, 'function');
    assert.equal(typeof Stats.computeCourseMatrix, 'function');
  });

  it('attaches window.UELStats cleanly in browser script mode without CommonJS module', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'stats-engine.js'), 'utf8');
    const sandbox = { window: {} };
    sandbox.self = sandbox.window;
    vm.runInNewContext(src, sandbox);
    assert.ok(sandbox.window.UELStats);
    assert.equal(sandbox.window.UELStats.normalizeVi('Đạt'), 'dat');
  });
});

describe('normalizeVi', () => {
  it('strips Vietnamese accents, handles đ/Đ, collapses whitespace, and lowercases', () => {
    assert.equal(Stats.normalizeVi('Đạt'), 'dat');
    assert.equal(Stats.normalizeVi('Đăng'), 'dang');
    assert.equal(Stats.normalizeVi('Ý'), 'y');
    assert.equal(Stats.normalizeVi('  Nguyễn   Thành   Đạt  '), 'nguyen thanh dat');
    assert.equal(Stats.normalizeVi('TRẦN HẢI ĐĂNG'), 'tran hai dang');
    assert.equal(Stats.normalizeVi('Lê Như Ý'), 'le nhu y');
  });

  it('handles null, undefined, and empty strings safely', () => {
    assert.equal(Stats.normalizeVi(null), '');
    assert.equal(Stats.normalizeVi(undefined), '');
    assert.equal(Stats.normalizeVi(''), '');
    assert.equal(Stats.normalizeVi('   '), '');
  });
});

describe('computeSessionStats', () => {
  it('handles null/empty class, missing students, or missing attendance safely', () => {
    assert.deepEqual(Stats.computeSessionStats(null, 'buoi_1'), {
      total: 0,
      countP: 0,
      countL: 0,
      countE: 0,
      countA: 0,
      unchecked: 0,
      presentChipCount: 0,
      hasData: false
    });

    assert.deepEqual(Stats.computeSessionStats({}, 'buoi_1'), {
      total: 0,
      countP: 0,
      countL: 0,
      countE: 0,
      countA: 0,
      unchecked: 0,
      presentChipCount: 0,
      hasData: false
    });

    const clsNoAtt = { students: [{ mssv: 'SV01' }, { mssv: 'SV02' }] };
    assert.deepEqual(Stats.computeSessionStats(clsNoAtt, 'buoi_1'), {
      total: 2,
      countP: 0,
      countL: 0,
      countE: 0,
      countA: 0,
      unchecked: 2,
      presentChipCount: 0,
      hasData: false
    });
  });

  it('computes P, L, E, A, unchecked, presentChipCount, and hasData accurately', () => {
    const cls = buildSampleClass();
    const s1 = Stats.computeSessionStats(cls, 'buoi_1');
    assert.deepEqual(s1, {
      total: 5,
      countP: 1,
      countL: 1,
      countE: 1,
      countA: 1,
      unchecked: 1,
      presentChipCount: 2,
      hasData: true
    });

    const s2 = Stats.computeSessionStats(cls, 'buoi_2');
    assert.deepEqual(s2, {
      total: 5,
      countP: 3,
      countL: 1,
      countE: 0,
      countA: 1,
      unchecked: 0,
      presentChipCount: 4,
      hasData: true
    });

    const s3 = Stats.computeSessionStats(cls, 'buoi_3');
    assert.deepEqual(s3, {
      total: 5,
      countP: 0,
      countL: 0,
      countE: 0,
      countA: 0,
      unchecked: 5,
      presentChipCount: 0,
      hasData: false
    });
  });

  it('computes presentChipCount across attMap entries matching renderSessionsStrip', () => {
    const cls = {
      students: [{ mssv: 'SV01' }],
      attendance: {
        s1: {
          SV01: { status: 'A' },
          SV_EXTRA: { status: 'P' },
          SV_EXTRA_LATE: { status: 'L' }
        }
      }
    };
    const stats = Stats.computeSessionStats(cls, 's1');
    assert.equal(stats.total, 1);
    assert.equal(stats.countA, 1);
    assert.equal(stats.countP, 0);
    assert.equal(stats.unchecked, 0);
    assert.equal(stats.presentChipCount, 2);
    assert.equal(stats.hasData, true);
  });
});

describe('computeAttendanceScore', () => {
  it('computes UEL default penalty formula accurately', () => {
    const full = Stats.computeAttendanceScore({ countA: 0, countL: 0, countE: 0 });
    assert.deepEqual(full, {
      rawScore: 10,
      clampedScore: 10,
      score10: '10.0',
      scoreNumber: 10
    });

    // 1 A (-1.0) + 1 L (-0.3) + 1 E (-0.2) = 8.5
    const mixed = Stats.computeAttendanceScore({ countA: 1, countL: 1, countE: 1 });
    assert.equal(mixed.rawScore, 8.5);
    assert.equal(mixed.clampedScore, 8.5);
    assert.equal(mixed.score10, '8.5');
    assert.equal(mixed.scoreNumber, 8.5);
  });

  it('clamps score at floor 0.0 when penalties exceed maxScore', () => {
    const heavyAbsent = Stats.computeAttendanceScore({ countA: 12, countL: 2, countE: 1 });
    assert.ok(heavyAbsent.rawScore < 0);
    assert.equal(heavyAbsent.clampedScore, 0);
    assert.equal(heavyAbsent.score10, '0.0');
    assert.equal(heavyAbsent.scoreNumber, 0);
  });

  it('supports custom weights and missing count fields', () => {
    const custom = Stats.computeAttendanceScore(
      { countA: 2, countL: 1 },
      { maxScore: 20, minScore: 2, absentPenalty: 2.5, latePenalty: 0.5, excusedPenalty: 0.1 }
    );
    assert.equal(custom.rawScore, 14.5);
    assert.equal(custom.clampedScore, 14.5);
    assert.equal(custom.score10, '14.5');
    assert.equal(custom.scoreNumber, 14.5);

    const floorCustom = Stats.computeAttendanceScore(
      { countA: 10 },
      { maxScore: 10, minScore: 1.5, absentPenalty: 2.0 }
    );
    assert.equal(floorCustom.rawScore, -10);
    assert.equal(floorCustom.clampedScore, 1.5);
    assert.equal(floorCustom.score10, '1.5');
    assert.equal(floorCustom.scoreNumber, 1.5);

    const emptyCounts = Stats.computeAttendanceScore(null);
    assert.equal(emptyCounts.score10, '10.0');
  });
});

describe('filterStudents', () => {
  it('handles empty/missing class safely', () => {
    assert.deepEqual(Stats.filterStudents(null, {}), []);
    assert.deepEqual(Stats.filterStudents({}, {}), []);
  });

  it('filters by status ALL, P, L, E, A, and NONE in session viewMode', () => {
    const cls = buildSampleClass();

    assert.equal(Stats.filterStudents(cls, { sessionId: 'buoi_1', statusFilter: 'ALL', viewMode: 'session' }).length, 5);
    assert.deepEqual(
      Stats.filterStudents(cls, { sessionId: 'buoi_1', statusFilter: 'P', viewMode: 'session' }).map(s => s.mssv),
      ['K244010001']
    );
    assert.deepEqual(
      Stats.filterStudents(cls, { sessionId: 'buoi_1', statusFilter: 'L', viewMode: 'session' }).map(s => s.mssv),
      ['K244010002']
    );
    assert.deepEqual(
      Stats.filterStudents(cls, { sessionId: 'buoi_1', statusFilter: 'E', viewMode: 'session' }).map(s => s.mssv),
      ['K244010003']
    );
    assert.deepEqual(
      Stats.filterStudents(cls, { sessionId: 'buoi_1', statusFilter: 'A', viewMode: 'session' }).map(s => s.mssv),
      ['K244010004']
    );
    assert.deepEqual(
      Stats.filterStudents(cls, { sessionId: 'buoi_1', statusFilter: 'NONE', viewMode: 'session' }).map(s => s.mssv),
      ['K244010005']
    );
  });

  it('ignores statusFilter when viewMode is matrix', () => {
    const cls = buildSampleClass();
    const res = Stats.filterStudents(cls, {
      sessionId: 'buoi_1',
      statusFilter: 'P',
      viewMode: 'matrix'
    });
    assert.equal(res.length, 5);
  });

  it('filters by searchQuery across MSSV and Vietnamese accented names (Đạt, Đăng, Ý)', () => {
    const cls = buildSampleClass();

    // Match Vietnamese names with and without diacritics
    assert.deepEqual(
      Stats.filterStudents(cls, { searchQuery: 'Đạt' }).map(s => s.mssv),
      ['K244010001']
    );
    assert.deepEqual(
      Stats.filterStudents(cls, { searchQuery: 'dat' }).map(s => s.mssv),
      ['K244010001']
    );
    assert.deepEqual(
      Stats.filterStudents(cls, { searchQuery: 'Đăng' }).map(s => s.mssv),
      ['K244010002']
    );
    assert.deepEqual(
      Stats.filterStudents(cls, { searchQuery: 'hai dang' }).map(s => s.mssv),
      ['K244010002']
    );
    assert.deepEqual(
      Stats.filterStudents(cls, { searchQuery: 'Ý' }).map(s => s.mssv),
      ['K244010001', 'K244010003']
    );
    assert.deepEqual(
      Stats.filterStudents(cls, { searchQuery: 'Như Ý' }).map(s => s.mssv),
      ['K244010003']
    );
    assert.deepEqual(
      Stats.filterStudents(cls, { searchQuery: 'nhu y' }).map(s => s.mssv),
      ['K244010003']
    );

    // Match MSSV case-insensitively
    assert.deepEqual(
      Stats.filterStudents(cls, { searchQuery: 'k244010004' }).map(s => s.mssv),
      ['K244010004']
    );

    // Combined searchQuery + statusFilter
    assert.deepEqual(
      Stats.filterStudents(cls, { sessionId: 'buoi_2', searchQuery: 'k24401', statusFilter: 'P', viewMode: 'session' }).map(s => s.mssv),
      ['K244010001', 'K244010003', 'K244010005']
    );
  });
});

describe('computeStudentCourseSummary', () => {
  it('aggregates cells, counts, clean bonus rounding, notes, and attendance score', () => {
    const cls = buildSampleClass();

    // Student 1: P, P, '' | bonus: 0.1 + 0.2 + '0.5' = 0.8 | note in Buổi 2
    const st1 = Stats.computeStudentCourseSummary(cls, cls.students[0]);
    assert.equal(st1.stt, 1);
    assert.equal(st1.mssv, 'K244010001');
    assert.equal(st1.fullName, 'Nguyễn Thành Đạt');
    assert.equal(st1.countP, 2);
    assert.equal(st1.countL, 0);
    assert.equal(st1.countE, 0);
    assert.equal(st1.countA, 0);
    assert.equal(st1.totalBonus, 0.8);
    assert.equal(st1.score10, '10.0');
    assert.equal(st1.scoreNumber, 10);
    assert.deepEqual(st1.notes, ['Buổi 2: Phát biểu tốt']);
    assert.equal(st1.cells.length, 3);
    assert.deepEqual(st1.cells[0], {
      sessionId: 'buoi_1',
      index: 1,
      title: 'Buổi 1',
      date: '04/03/2026',
      status: 'P',
      note: ''
    });
    assert.deepEqual(st1.cells[2], {
      sessionId: 'buoi_3',
      index: 3,
      title: 'Buổi 3',
      date: '18/03/2026',
      status: '',
      note: ''
    });

    // Student 2: L, L, '' -> 10 - 0.6 = 9.4 | bonus: 0.5 + NaN -> 0.5 | note in Buổi 1
    const st2 = Stats.computeStudentCourseSummary(cls, cls.students[1]);
    assert.equal(st2.countL, 2);
    assert.equal(st2.totalBonus, 0.5);
    assert.equal(st2.score10, '9.4');
    assert.equal(st2.scoreNumber, 9.4);
    assert.deepEqual(st2.notes, ['Buổi 1: Kẹt xe']);

    // Check 0.1 + 0.2 float rounding without '0.5'
    const clsFloat = {
      sessions: [{ id: 's1', index: 1, title: 'B1', date: '01/01/2026' }, { id: 's2', index: 2, title: 'B2', date: '08/01/2026' }],
      attendance: {},
      bonus: { s1: { SV1: 0.1 }, s2: { SV1: 0.2 } }
    };
    const floatSum = Stats.computeStudentCourseSummary(clsFloat, { stt: 1, mssv: 'SV1', fullName: 'Test' });
    assert.equal(floatSum.totalBonus, 0.3);
  });
});

describe('computeCourseMatrix', () => {
  it('handles empty classes cleanly with averageScore = 0', () => {
    const empty = Stats.computeCourseMatrix({ students: [], sessions: [] });
    assert.deepEqual(empty, {
      rows: [],
      totals: {
        studentCount: 0,
        sessionCount: 0,
        totalP: 0,
        totalL: 0,
        totalE: 0,
        totalA: 0,
        totalBonus: 0,
        averageScore: 0
      }
    });
  });

  it('computes full course matrix rows and aggregate totals accurately', () => {
    const cls = buildSampleClass();
    const matrix = Stats.computeCourseMatrix(cls);

    assert.equal(matrix.rows.length, 5);
    // Scores:
    // st1: 10.0 (2P), bonus 0.8
    // st2: 9.4  (2L), bonus 0.5
    // st3: 9.8  (1E, 1P), bonus 1.25
    // st4: 8.0  (2A), bonus 0
    // st5: 10.0 (1P), bonus 0
    // Sum scores = 47.2 -> average = 47.2 / 5 = 9.44
    // Total bonus = 0.8 + 0.5 + 1.25 = 2.55
    assert.deepEqual(matrix.totals, {
      studentCount: 5,
      sessionCount: 3,
      totalP: 4,
      totalL: 2,
      totalE: 1,
      totalA: 2,
      totalBonus: 2.55,
      averageScore: 9.44
    });
  });

  it('supports filtering via searchQuery, explicit students array, and custom weights', () => {
    const cls = buildSampleClass();

    const filteredMatrix = Stats.computeCourseMatrix(cls, { searchQuery: 'Đăng' });
    assert.equal(filteredMatrix.totals.studentCount, 1);
    assert.equal(filteredMatrix.rows[0].mssv, 'K244010002');
    assert.equal(filteredMatrix.totals.averageScore, 9.4);

    const subsetMatrix = Stats.computeCourseMatrix(cls, {
      students: [cls.students[2], cls.students[3]],
      weights: { absentPenalty: 2.0, excusedPenalty: 0.5 }
    });
    // st3: 1E -> 9.5; st4: 2A -> 6.0; avg = 7.75
    assert.equal(subsetMatrix.totals.studentCount, 2);
    assert.equal(subsetMatrix.rows[0].scoreNumber, 9.5);
    assert.equal(subsetMatrix.rows[1].scoreNumber, 6);
    assert.equal(subsetMatrix.totals.averageScore, 7.75);
  });
});
