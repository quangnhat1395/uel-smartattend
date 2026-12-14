/**
 * UEL SmartAttend - Bộ tính thống kê buổi học, lọc sinh viên & điểm chuyên cần.
 *
 * Module độc lập không phụ thuộc thư viện ngoài hay thứ tự nạp file khác.
 * Có thể nạp bằng <script> (window.UELStats) hoặc require() trong Node để test.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    var api = factory();
    if (root) {
      root.UELStats = api;
    }
    if (typeof window !== 'undefined' && window && window !== root) {
      window.UELStats = api;
    }
  }
})(typeof self !== 'undefined' ? self : (typeof window !== 'undefined' ? window : this), function () {
  'use strict';

  var DEFAULT_SCORE_WEIGHTS = Object.freeze({
    maxScore: 10,
    minScore: 0,
    absentPenalty: 1.0,
    latePenalty: 0.3,
    excusedPenalty: 0.2
  });

  /**
   * Chuẩn hoá chuỗi tiếng Việt (bỏ dấu, đ/Đ -> d, gộp khoảng trắng, chữ thường)
   * để tìm kiếm họ tên không phụ thuộc dấu câu hay hoa/thường.
   */
  function normalizeVi(str) {
    return String(str == null ? '' : str)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'd')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  /**
   * Tính thống kê điểm danh của một buổi học.
   * @param {Object} cls Đối tượng lớp học
   * @param {string} sessionId Mã buổi học
   */
  function computeSessionStats(cls, sessionId) {
    var students = (cls && Array.isArray(cls.students)) ? cls.students : [];
    var attMap = (cls && cls.attendance && sessionId != null && cls.attendance[sessionId] && typeof cls.attendance[sessionId] === 'object')
      ? cls.attendance[sessionId]
      : {};

    var total = students.length;
    var countP = 0;
    var countL = 0;
    var countE = 0;
    var countA = 0;

    for (var i = 0; i < students.length; i++) {
      var st = students[i];
      var rec = (st && st.mssv != null) ? attMap[st.mssv] : null;
      if (!rec) continue;
      if (rec.status === 'P') countP += 1;
      else if (rec.status === 'L') countL += 1;
      else if (rec.status === 'E') countE += 1;
      else if (rec.status === 'A') countA += 1;
    }

    var unchecked = total - countP - countL - countE - countA;
    var attKeys = Object.keys(attMap);
    var hasData = attKeys.length > 0;
    var presentChipCount = 0;
    for (var k = 0; k < attKeys.length; k++) {
      var entry = attMap[attKeys[k]];
      if (entry && (entry.status === 'P' || entry.status === 'L')) {
        presentChipCount += 1;
      }
    }

    return {
      total: total,
      countP: countP,
      countL: countL,
      countE: countE,
      countA: countA,
      unchecked: unchecked,
      presentChipCount: presentChipCount,
      hasData: hasData
    };
  }

  /**
   * Tính điểm chuyên cần theo quy tắc trừ điểm UEL (hoặc trọng số tuỳ chỉnh).
   * @param {Object} counts { countA, countL, countE }
   * @param {Object} [weights] Trọng số tuỳ chọn ghi đè DEFAULT_SCORE_WEIGHTS
   */
  function computeAttendanceScore(counts, weights) {
    var c = counts || {};
    var w = Object.assign({}, DEFAULT_SCORE_WEIGHTS, weights || {});

    var maxScore = isFinite(Number(w.maxScore)) ? Number(w.maxScore) : DEFAULT_SCORE_WEIGHTS.maxScore;
    var minScore = isFinite(Number(w.minScore)) ? Number(w.minScore) : DEFAULT_SCORE_WEIGHTS.minScore;
    var absentPenalty = isFinite(Number(w.absentPenalty)) ? Number(w.absentPenalty) : DEFAULT_SCORE_WEIGHTS.absentPenalty;
    var latePenalty = isFinite(Number(w.latePenalty)) ? Number(w.latePenalty) : DEFAULT_SCORE_WEIGHTS.latePenalty;
    var excusedPenalty = isFinite(Number(w.excusedPenalty)) ? Number(w.excusedPenalty) : DEFAULT_SCORE_WEIGHTS.excusedPenalty;

    var countA = Number(c.countA) || 0;
    var countL = Number(c.countL) || 0;
    var countE = Number(c.countE) || 0;

    var rawScore = maxScore - (countA * absentPenalty + countL * latePenalty + countE * excusedPenalty);
    var clampedScore = Math.max(minScore, Math.min(maxScore, rawScore));
    var score10 = clampedScore.toFixed(1);
    var scoreNumber = Number(score10);

    return {
      rawScore: rawScore,
      clampedScore: clampedScore,
      score10: score10,
      scoreNumber: scoreNumber
    };
  }

  /**
   * Lọc danh sách sinh viên theo từ khoá tìm kiếm (MSSV / Họ tên) và bộ lọc trạng thái.
   * @param {Object} cls Đối tượng lớp học
   * @param {Object} [opts] { sessionId, searchQuery = '', statusFilter = 'ALL', viewMode = 'session' }
   */
  function filterStudents(cls, opts) {
    if (!cls || !Array.isArray(cls.students)) return [];
    var o = opts || {};
    var sessionId = o.sessionId;
    var searchQuery = (o.searchQuery !== undefined && o.searchQuery !== null) ? String(o.searchQuery) : '';
    var statusFilter = o.statusFilter ? String(o.statusFilter) : 'ALL';
    var viewMode = o.viewMode ? String(o.viewMode) : 'session';

    var q = normalizeVi(searchQuery);
    var attMap = (cls.attendance && sessionId != null && cls.attendance[sessionId] && typeof cls.attendance[sessionId] === 'object')
      ? cls.attendance[sessionId]
      : {};

    return cls.students.filter(function (st) {
      if (!st) return false;
      if (q) {
        var mssvLower = String(st.mssv == null ? '' : st.mssv).toLowerCase();
        var fullNameRaw = st.fullName != null
          ? st.fullName
          : ((st.firstName || '') + ' ' + (st.lastName || ''));
        var matchMssv = mssvLower.indexOf(q) !== -1;
        var matchName = normalizeVi(fullNameRaw).indexOf(q) !== -1;
        if (!matchMssv && !matchName) return false;
      }
      if (viewMode === 'session' && statusFilter !== 'ALL') {
        var rec = st.mssv != null ? attMap[st.mssv] : null;
        var stStatus = (rec && rec.status) ? rec.status : 'NONE';
        if (stStatus !== statusFilter) return false;
      }
      return true;
    });
  }

  /**
   * Tổng hợp kết quả điểm danh, điểm cộng, ghi chú và điểm chuyên cần toàn khoá của 1 sinh viên.
   * @param {Object} cls Đối tượng lớp học
   * @param {Object} student Đối tượng sinh viên
   * @param {Object} [weights] Trọng số tính điểm tuỳ chọn
   */
  function computeStudentCourseSummary(cls, student, weights) {
    var st = student || {};
    var mssv = st.mssv != null ? String(st.mssv) : '';
    var sessions = (cls && Array.isArray(cls.sessions)) ? cls.sessions : [];
    var attendanceAll = (cls && cls.attendance && typeof cls.attendance === 'object') ? cls.attendance : {};
    var bonusAll = (cls && cls.bonus && typeof cls.bonus === 'object') ? cls.bonus : {};

    var cells = [];
    var countP = 0;
    var countL = 0;
    var countE = 0;
    var countA = 0;
    var totalBonus = 0;
    var notes = [];

    for (var i = 0; i < sessions.length; i++) {
      var s = sessions[i] || {};
      var sid = s.id;
      var sessionAtt = (sid != null && attendanceAll[sid] && typeof attendanceAll[sid] === 'object')
        ? attendanceAll[sid]
        : {};
      var rec = mssv ? sessionAtt[mssv] : null;
      var status = (rec && rec.status) ? rec.status : '';
      var note = (rec && rec.note) ? String(rec.note) : '';

      if (status === 'P') countP += 1;
      else if (status === 'L') countL += 1;
      else if (status === 'E') countE += 1;
      else if (status === 'A') countA += 1;

      if (rec && rec.note) {
        notes.push(String(s.title || '') + ': ' + String(rec.note));
      }

      cells.push({
        sessionId: sid,
        index: s.index,
        title: s.title,
        date: s.date,
        status: status,
        note: note
      });

      var sessionBonus = (sid != null && bonusAll[sid] && typeof bonusAll[sid] === 'object')
        ? bonusAll[sid][mssv]
        : undefined;
      if (sessionBonus !== undefined && sessionBonus !== null && sessionBonus !== '' && typeof sessionBonus !== 'boolean') {
        var bNum = Number(sessionBonus);
        if (isFinite(bNum)) {
          totalBonus += bNum;
        }
      }
    }

    totalBonus = Math.round(totalBonus * 100) / 100;
    var scoreObj = computeAttendanceScore(
      { countA: countA, countL: countL, countE: countE },
      weights
    );

    return {
      stt: st.stt,
      mssv: st.mssv,
      fullName: st.fullName,
      cells: cells,
      countP: countP,
      countL: countL,
      countE: countE,
      countA: countA,
      totalBonus: totalBonus,
      rawScore: scoreObj.rawScore,
      clampedScore: scoreObj.clampedScore,
      score10: scoreObj.score10,
      scoreNumber: scoreObj.scoreNumber,
      notes: notes
    };
  }

  /**
   * Tính bảng ma trận điểm danh toàn khoá cho danh sách sinh viên và thống kê tổng hợp.
   * @param {Object} cls Đối tượng lớp học
   * @param {Object} [opts] { students, sessionId, searchQuery, statusFilter, viewMode = 'matrix', weights }
   */
  function computeCourseMatrix(cls, opts) {
    var o = opts || {};
    var targetStudents = Array.isArray(o.students)
      ? o.students
      : filterStudents(cls, {
          sessionId: o.sessionId,
          searchQuery: o.searchQuery,
          statusFilter: o.statusFilter,
          viewMode: o.viewMode || 'matrix'
        });

    var rows = [];
    var totalP = 0;
    var totalL = 0;
    var totalE = 0;
    var totalA = 0;
    var totalBonus = 0;
    var scoreSum = 0;

    for (var i = 0; i < targetStudents.length; i++) {
      var summary = computeStudentCourseSummary(cls, targetStudents[i], o.weights);
      rows.push(summary);
      totalP += summary.countP;
      totalL += summary.countL;
      totalE += summary.countE;
      totalA += summary.countA;
      totalBonus += summary.totalBonus;
      scoreSum += summary.scoreNumber;
    }

    totalBonus = Math.round(totalBonus * 100) / 100;
    var studentCount = rows.length;
    var sessionCount = (cls && Array.isArray(cls.sessions)) ? cls.sessions.length : 0;
    var averageScore = studentCount > 0 ? Math.round((scoreSum / studentCount) * 100) / 100 : 0;

    return {
      rows: rows,
      totals: {
        studentCount: studentCount,
        sessionCount: sessionCount,
        totalP: totalP,
        totalL: totalL,
        totalE: totalE,
        totalA: totalA,
        totalBonus: totalBonus,
        averageScore: averageScore
      }
    };
  }

  return {
    DEFAULT_SCORE_WEIGHTS: DEFAULT_SCORE_WEIGHTS,
    normalizeVi: normalizeVi,
    computeSessionStats: computeSessionStats,
    computeAttendanceScore: computeAttendanceScore,
    filterStudents: filterStudents,
    computeStudentCourseSummary: computeStudentCourseSummary,
    computeCourseMatrix: computeCourseMatrix
  };
});
