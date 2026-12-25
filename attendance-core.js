/**
 * UEL SmartAttend - Lõi nghiệp vụ điểm danh, chuẩn hoá dữ liệu lớp & thao tác buổi học.
 *
 * Module độc lập (zero-dependency), dùng chung cho trình duyệt (window.UELAttendance)
 * và Node.js (CommonJS module.exports) để kiểm thử tự động.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    if (root) root.UELAttendance = api;
    if (typeof window !== 'undefined' && window && window !== root) {
      window.UELAttendance = api;
    }
  }
})(typeof self !== 'undefined' ? self : (typeof window !== 'undefined' ? window : globalThis), function () {
  'use strict';

  function defaultTimeStr() {
    return new Date().toLocaleTimeString('vi-VN', { hour12: false });
  }

  function resolveTimeStr(nowTimeStr) {
    return (typeof nowTimeStr === 'string' && nowTimeStr.length > 0)
      ? nowTimeStr
      : defaultTimeStr();
  }

  // ================== TIỆN ÍCH CHUỖI, ĐIỂM CỘNG & NGÀY THÁNG ==================

  /** Chuẩn hoá chuỗi tiếng Việt không dấu, chữ thường, gộp khoảng trắng. */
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

  /** Điểm cộng: cho phép 0 – 10, nhập kiểu 1,5 cũng hiểu, làm tròn 2 chữ số thập phân. */
  function parseBonus(value) {
    if (value === null || value === undefined) return null;
    var text = String(value).trim().replace(/,/g, '.');
    if (text === '') return null;
    var n = Number(text);
    if (!isFinite(n)) return null;
    return Math.max(0, Math.min(10, Math.round(n * 100) / 100));
  }

  function formatBonus(value) {
    if (value === null || value === undefined || value === '') return '';
    if (typeof value === 'boolean') return '';
    if (typeof value === 'string' && value.trim() === '') return '';
    var n = Number(value);
    if (!isFinite(n)) return '';
    return String(Math.round(n * 100) / 100);
  }

  /** Phân tích ngày DD/MM/YYYY hoặc D-M-YYYY, từ chối ngày lịch không hợp lệ (vd 31/02/2026). */
  function parseDdMmYyyy(str) {
    if (!str) return null;
    var m = String(str).trim().match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (!m) return null;
    var day = Number(m[1]);
    var month = Number(m[2]);
    var year = Number(m[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1) return null;
    var d = new Date(year, month - 1, day);
    d.setFullYear(year);
    if (
      isNaN(d.getTime()) ||
      d.getFullYear() !== year ||
      d.getMonth() !== month - 1 ||
      d.getDate() !== day
    ) {
      return null;
    }
    return d;
  }

  function formatDdMmYyyy(date) {
    if (!date || typeof date.getTime !== 'function' || isNaN(date.getTime())) return '';
    var d = String(date.getDate()).padStart(2, '0');
    var m = String(date.getMonth() + 1).padStart(2, '0');
    var y = String(date.getFullYear()).padStart(4, '0');
    return d + '/' + m + '/' + y;
  }

  // ================== SINH BUỔI HỌC & CHUẨN HOÁ LỚP HỌC PHẦN ==================

  function generateWeeklySessions(startStr, endStr, dayOfWeekLabel, scheduleDetail) {
    var start = parseDdMmYyyy(startStr);
    var end = parseDdMmYyyy(endStr);
    var sessions = [];
    var dayLabel = dayOfWeekLabel || 'Thứ 4';
    var detail = scheduleDetail || '';

    if (start && end && end >= start) {
      var cur = new Date(start.getTime());
      var idx = 1;
      while (cur <= end && idx <= 25) {
        sessions.push({
          id: 'buoi_' + idx,
          index: idx,
          title: 'Buổi ' + idx,
          date: formatDdMmYyyy(cur),
          dayOfWeek: dayLabel,
          note: detail
        });
        cur.setDate(cur.getDate() + 7);
        idx++;
      }
    }

    if (sessions.length === 0) {
      for (var i = 1; i <= 10; i++) {
        sessions.push({
          id: 'buoi_' + i,
          index: i,
          title: 'Buổi ' + i,
          date: 'Tuần ' + i,
          dayOfWeek: dayLabel,
          note: detail
        });
      }
    }
    return sessions;
  }

  function normalizeClassRecord(cls) {
    if (!cls || typeof cls !== 'object' || Array.isArray(cls)) return null;
    cls.students = Array.isArray(cls.students) ? cls.students : [];
    cls.sessions = (Array.isArray(cls.sessions) && cls.sessions.length > 0)
      ? cls.sessions
      : generateWeeklySessions(cls.startDate, cls.endDate, cls.dayOfWeek, cls.rawScheduleLine);
    cls.attendance = (cls.attendance && typeof cls.attendance === 'object' && !Array.isArray(cls.attendance))
      ? cls.attendance
      : {};
    cls.bonus = (cls.bonus && typeof cls.bonus === 'object' && !Array.isArray(cls.bonus))
      ? cls.bonus
      : {};

    cls.students.forEach(function (st) {
      if (!st || typeof st !== 'object') return;
      st.mssv = String(st.mssv || '').trim().toUpperCase();
      st.fullName = String(st.fullName || [st.firstName, st.lastName].filter(Boolean).join(' '))
        .replace(/\s+/g, ' ')
        .trim();
      if (typeof st.lastName === 'string') {
        st.lastName = st.lastName.trim();
      }
      if (!st.lastName) {
        var parts = st.fullName.split(' ').filter(Boolean);
        st.lastName = parts.length ? parts[parts.length - 1] : '';
        st.firstName = parts.slice(0, -1).join(' ');
      }
      st.stt = Number(st.stt) || 0;
    });
    return cls;
  }

  // ================== ĐỐI CHIẾU TÊN & GHI NHẬN ĐIỂM DANH ==================

  function namesMatch(student, inputName) {
    if (!student || typeof student !== 'object') return false;
    var expected = normalizeVi(student.fullName);
    var input = normalizeVi(inputName);
    if (!expected || !input) return false;
    if (expected === input) return true;
    var lastName = normalizeVi(student.lastName || '');
    return Boolean(lastName) && input.endsWith(lastName);
  }

  function recordStudentCheckin(classes, payload, options) {
    var list = Array.isArray(classes) ? classes : [];
    var data = payload || {};
    var opts = options || {};
    var classId = data.classId;
    var sessionId = data.sessionId;
    var method = data.method || 'QR';
    var token = data.token || '';
    var note = data.note || '';
    var allowUnknown = Boolean(data.allowUnknown);
    var dryRun = Boolean(data.dryRun);
    var rawStatus = String(data.status || '').toUpperCase();
    var status = ['P', 'L', 'E', 'A'].indexOf(rawStatus) >= 0 ? rawStatus : 'P';

    var cls = list.find(function (c) { return c && c.id === classId; });
    if (!cls && list.length === 1) cls = list[0];
    if (!cls) {
      return {
        ok: false,
        code: 'CLASS_NOT_FOUND',
        message: 'Không tìm thấy lớp học phần trên máy này. Hãy mở trang sinh viên bằng địa chỉ LAN do giảng viên cung cấp.'
      };
    }

    var sessions = Array.isArray(cls.sessions) ? cls.sessions : [];
    var session = sessions.find(function (s) { return s && s.id === sessionId; });
    if (!session) {
      return {
        ok: false,
        code: 'SESSION_NOT_FOUND',
        message: 'Không tìm thấy buổi học này. Vui lòng quét lại mã QR mới trên màn hình giảng viên.'
      };
    }

    var cleanMssv = String(data.mssvRaw || '').trim().toUpperCase();
    var cleanName = String(data.fullNameRaw || '').trim().replace(/\s+/g, ' ');
    var bonusInput = parseBonus(data.bonus);
    if (!cleanMssv || !cleanName) {
      return { ok: false, code: 'MISSING_INFO', message: 'Vui lòng nhập đầy đủ MSSV và Họ tên!' };
    }

    var studentList = Array.isArray(cls.students) ? cls.students : [];
    var student = studentList.find(function (st) {
      return st && String(st.mssv).toUpperCase() === cleanMssv;
    });
    var pendingAdd = false;
    if (student) {
      if (!namesMatch(student, cleanName)) {
        return {
          ok: false,
          code: 'NAME_MISMATCH',
          message: 'MSSV ' + cleanMssv + ' trong danh sách lớp là "' + student.fullName + '", không khớp với tên vừa nhập "' + cleanName + '". Vui lòng kiểm tra lại!'
        };
      }
    } else {
      if (!allowUnknown) {
        return {
          ok: false,
          code: 'NOT_IN_LIST',
          message: 'MSSV ' + cleanMssv + ' không có trong danh sách lớp đã nhập từ Excel. Vui lòng kiểm tra lại MSSV hoặc liên hệ giảng viên.'
        };
      }
      var parts = cleanName.split(' ');
      var lastName = parts.pop() || cleanName;
      var firstName = parts.join(' ');
      student = {
        stt: studentList.length + 1,
        mssv: cleanMssv,
        classSv: 'Bổ sung',
        firstName: firstName,
        lastName: lastName,
        fullName: cleanName,
        dob: ''
      };
      pendingAdd = true;
    }

    var attMap = (cls.attendance && cls.attendance[session.id]) ? cls.attendance[session.id] : {};
    var existing = attMap[student.mssv] || null;
    var existingBonus = (cls.bonus && cls.bonus[session.id]) ? cls.bonus[session.id][student.mssv] : null;
    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        wouldAdd: pendingAdd,
        alreadyChecked: Boolean(existing),
        student: student,
        session: session,
        cls: cls,
        record: existing,
        bonus: existingBonus
      };
    }

    if (pendingAdd) {
      if (!Array.isArray(cls.students)) cls.students = [];
      cls.students.push(student);
    }
    if (!cls.attendance || typeof cls.attendance !== 'object') cls.attendance = {};
    if (!cls.attendance[session.id]) cls.attendance[session.id] = {};

    var rawTimeOpt = typeof opts === 'string' ? opts : opts.nowTimeStr;
    var nowStr = resolveTimeStr(rawTimeOpt);
    var finalNote = note || (existing && existing.note ? existing.note : (student.classSv === 'Bổ sung' ? 'SV ngoài danh sách Excel' : ''));

    cls.attendance[session.id][student.mssv] = {
      status: status,
      time: nowStr,
      method: method,
      token: token || (existing ? existing.token : ''),
      note: finalNote
    };

    if (!cls.bonus || typeof cls.bonus !== 'object') cls.bonus = {};
    if (!cls.bonus[session.id]) cls.bonus[session.id] = {};
    if (bonusInput !== null) {
      cls.bonus[session.id][student.mssv] = bonusInput;
    }
    var storedBonus = cls.bonus[session.id][student.mssv];

    return {
      ok: true,
      alreadyChecked: Boolean(existing),
      student: student,
      session: session,
      cls: cls,
      record: cls.attendance[session.id][student.mssv],
      bonus: storedBonus
    };
  }

  // ================== THAO TÁC THỦ CÔNG & HÀNG LOẠT TRONG BUỔI ==================

  function toggleManualAttendance(cls, sessionId, mssv, newStatus, nowTimeStr) {
    if (!cls || !sessionId || !mssv || !newStatus) return null;
    if (!cls.attendance || typeof cls.attendance !== 'object') cls.attendance = {};
    if (!cls.attendance[sessionId]) cls.attendance[sessionId] = {};
    var curr = cls.attendance[sessionId][mssv];
    if (curr && curr.status === newStatus) {
      delete cls.attendance[sessionId][mssv];
      return null;
    }
    var rec = {
      status: newStatus,
      time: resolveTimeStr(nowTimeStr),
      method: 'MANUAL',
      token: '',
      note: (curr && curr.note) ? curr.note : ''
    };
    cls.attendance[sessionId][mssv] = rec;
    return rec;
  }

  function setAttendanceNote(cls, sessionId, mssv, rawNote, nowTimeStr) {
    if (!cls || !sessionId || !mssv) return null;
    if (!cls.attendance || typeof cls.attendance !== 'object') cls.attendance = {};
    if (!cls.attendance[sessionId]) cls.attendance[sessionId] = {};
    var trimmed = String(rawNote == null ? '' : rawNote).trim();
    if (!cls.attendance[sessionId][mssv]) {
      cls.attendance[sessionId][mssv] = {
        status: 'P',
        time: resolveTimeStr(nowTimeStr),
        method: 'MANUAL',
        token: '',
        note: trimmed
      };
    } else {
      cls.attendance[sessionId][mssv].note = trimmed;
    }
    return cls.attendance[sessionId][mssv];
  }

  function setSessionBonus(cls, sessionId, mssv, rawValue) {
    if (!cls || !sessionId || !mssv) return null;
    if (!cls.bonus || typeof cls.bonus !== 'object') cls.bonus = {};
    if (!cls.bonus[sessionId]) cls.bonus[sessionId] = {};
    var value = parseBonus(rawValue);
    if (value === null) {
      delete cls.bonus[sessionId][mssv];
      return null;
    }
    cls.bonus[sessionId][mssv] = value;
    return value;
  }

  function markRemainingAbsent(cls, sessionId, nowTimeStr) {
    if (!cls || !sessionId) return 0;
    if (!cls.attendance || typeof cls.attendance !== 'object') cls.attendance = {};
    if (!cls.attendance[sessionId]) cls.attendance[sessionId] = {};
    var students = Array.isArray(cls.students) ? cls.students : [];
    var marked = 0;
    var nowStr = resolveTimeStr(nowTimeStr);
    students.forEach(function (st) {
      if (!st || !st.mssv) return;
      if (!cls.attendance[sessionId][st.mssv]) {
        cls.attendance[sessionId][st.mssv] = {
          status: 'A',
          time: nowStr,
          method: 'MANUAL',
          token: '',
          note: ''
        };
        marked++;
      }
    });
    return marked;
  }

  function markAllPresent(cls, sessionId, nowTimeStr) {
    if (!cls || !sessionId) return 0;
    if (!cls.attendance || typeof cls.attendance !== 'object') cls.attendance = {};
    if (!cls.attendance[sessionId]) cls.attendance[sessionId] = {};
    var students = Array.isArray(cls.students) ? cls.students : [];
    var nowStr = resolveTimeStr(nowTimeStr);
    students.forEach(function (st) {
      if (!st || !st.mssv) return;
      var prev = cls.attendance[sessionId][st.mssv];
      cls.attendance[sessionId][st.mssv] = {
        status: 'P',
        time: nowStr,
        method: 'MANUAL',
        token: '',
        note: (prev && prev.note) ? prev.note : ''
      };
    });
    return students.length;
  }

  /**
   * Giảng viên tự thêm 1 SV ngoài danh sách Excel (SV không quét được QR / chưa có tên trong lớp).
   * Không cho trùng MSSV. Nếu có sessionId + status thì điểm danh luôn buổi đó.
   */
  function addStudentToClass(cls, data, nowTimeStr) {
    if (!cls) return { ok: false, code: 'CLASS_NOT_FOUND', message: 'Chưa chọn lớp học phần.' };
    data = data || {};
    var mssv = String(data.mssv || '').replace(/\s+/g, '').toUpperCase();
    var fullName = String(data.fullName || '').replace(/\s+/g, ' ').trim();
    if (!mssv || !fullName) {
      return { ok: false, code: 'MISSING_INFO', message: 'Vui lòng nhập đầy đủ MSSV và Họ tên!' };
    }
    if (!/^[A-Z0-9._-]{3,20}$/.test(mssv)) {
      return { ok: false, code: 'BAD_MSSV', message: 'MSSV "' + mssv + '" không hợp lệ (chỉ gồm chữ và số, 3–20 ký tự).' };
    }
    if (!Array.isArray(cls.students)) cls.students = [];
    var dup = cls.students.find(function (s) { return s && String(s.mssv).toUpperCase() === mssv; });
    if (dup) {
      return { ok: false, code: 'DUPLICATE', student: dup,
        message: 'MSSV ' + mssv + ' đã có trong danh sách lớp (' + dup.fullName + ').' };
    }
    var parts = fullName.split(' ');
    var lastName = parts.pop() || fullName;
    var maxStt = cls.students.reduce(function (m, s) { return Math.max(m, Number(s && s.stt) || 0); }, 0);
    var student = {
      stt: maxStt + 1,
      mssv: mssv,
      classSv: String(data.classSv || '').trim() || 'Bổ sung',
      firstName: parts.join(' '),
      lastName: lastName,
      fullName: fullName,
      dob: ''
    };
    cls.students.push(student);

    var record = null;
    var status = String(data.status || '').toUpperCase();
    if (data.sessionId && ['P', 'L', 'E', 'A'].indexOf(status) >= 0) {
      if (!cls.attendance || typeof cls.attendance !== 'object') cls.attendance = {};
      if (!cls.attendance[data.sessionId]) cls.attendance[data.sessionId] = {};
      record = {
        status: status,
        time: resolveTimeStr(nowTimeStr),
        method: 'MANUAL',
        token: '',
        note: 'SV ngoài danh sách Excel (GV thêm)'
      };
      cls.attendance[data.sessionId][mssv] = record;
    }
    return { ok: true, student: student, record: record };
  }

  // ================== KHÔI PHỤC ĐIỂM DANH TỪ FILE EXCEL ĐÃ XUẤT / BẢN SAO LƯU ==================

  var LABEL_TO_STATUS = {
    'co mat': 'P',
    'di tre': 'L',
    'vang co phep': 'E',
    'vang khong phep': 'A'
  };

  function cellText(row, i) {
    var v = row ? row[i] : '';
    return v === undefined || v === null ? '' : String(v).trim();
  }

  /**
   * Đọc ngược sheet "DiemDanh" do phần mềm xuất (excel-export.js) thành kết quả điểm danh.
   * File chỉ có TỔNG điểm cộng, nên chỉ gán được cho buổi học khi file có đúng 1 buổi có kết quả.
   */
  function parseAttendanceExport(sheets) {
    var fail = { ok: false, message: 'Đây không phải file Excel do nút "Xuất Excel Điểm Danh" tạo ra.' };
    var list = Array.isArray(sheets) ? sheets : [];
    for (var s = 0; s < list.length; s++) {
      var rows = (list[s] && list[s].rows) || [];
      var h = -1;
      for (var i = 0; i < Math.min(rows.length, 20); i++) {
        if (cellText(rows[i], 0) === 'STT' && cellText(rows[i], 1) === 'Mã SV' && cellText(rows[i], 5) === 'Ngày sinh') { h = i; break; }
      }
      if (h < 0) continue;

      var classCode = '';
      for (var r = 0; r < h; r++) {
        for (var c = 0; c < (rows[r] || []).length; c++) {
          var m = /^Lớp học phần:\s*(.+)$/.exec(cellText(rows[r], c));
          if (m) classCode = m[1].trim();
        }
      }
      var endCol = -1;
      var bonusCol = -1;
      var noteCol = -1;
      for (var k = 6; k < rows[h].length; k++) {
        var head = cellText(rows[h], k);
        if (head === 'Có mặt' && endCol < 0) endCol = k;
        if (head === 'Tổng điểm cộng') bonusCol = k;
        if (head === 'Ghi chú') noteCol = k;
      }
      if (!classCode || endCol < 0) return fail;

      var src = { classCode: classCode, students: [], sessions: [], attendance: {}, bonus: {} };
      for (var col = 6; col < endCol; col++) {
        var hm = /^([\s\S]*) \(([^()]*)\)$/.exec(cellText(rows[h], col));
        src.sessions.push({ id: 'col_' + col, col: col, title: hm ? hm[1].trim() : cellText(rows[h], col), date: hm ? hm[2].trim() : '' });
      }
      var totals = [];
      for (var d = h + 1; d < rows.length; d++) {
        var mssv = cellText(rows[d], 1).toUpperCase();
        if (!mssv) continue;
        src.students.push({ mssv: mssv, dob: cellText(rows[d], 5) });
        var notes = noteCol >= 0 ? cellText(rows[d], noteCol) : '';
        src.sessions.forEach(function (ses, idx) {
          var status = LABEL_TO_STATUS[normalizeVi(cellText(rows[d], ses.col))];
          if (!status) return;
          var note = '';
          var at = ('; ' + notes).indexOf('; ' + ses.title + ': ');
          if (at >= 0) {
            note = notes.slice(at + ses.title.length + 2);
            src.sessions.slice(idx + 1).forEach(function (next) {
              var cut = note.indexOf('; ' + next.title + ': ');
              if (cut >= 0) note = note.slice(0, cut);
            });
          }
          if (!src.attendance[ses.id]) src.attendance[ses.id] = {};
          src.attendance[ses.id][mssv] = { status: status, time: '', method: 'RESTORED', token: '', note: note };
        });
        var total = bonusCol >= 0 ? parseBonus(cellText(rows[d], bonusCol)) : null;
        if (total) totals.push([mssv, total]);
      }
      var used = Object.keys(src.attendance);
      if (used.length === 1) {
        src.bonus[used[0]] = {};
        totals.forEach(function (t) { src.bonus[used[0]][t[0]] = t[1]; });
      }
      src.bonusSkipped = used.length > 1 && totals.length > 0;
      return { ok: true, src: src };
    }
    return fail;
  }

  /**
   * Điền kết quả từ src vào cls, CHỈ vào ô đang trống: không bao giờ sửa kết quả đang có.
   * dryRun = true: chỉ đếm, không thay đổi gì (dùng để xem trước).
   */
  function restoreMissingAttendance(cls, src, dryRun) {
    var out = { records: 0, bonus: 0, dobs: 0, kept: 0, sessions: [], notInClass: [], unmatchedSessions: [] };
    if (!cls || !src) return out;
    var byMssv = {};
    (cls.students || []).forEach(function (st) { if (st && st.mssv) byMssv[String(st.mssv).toUpperCase()] = st; });
    var missing = {};
    var has = function (v) { return v !== undefined && v !== null && v !== ''; };

    (src.students || []).forEach(function (s) {
      var st = s && byMssv[String(s.mssv || '').toUpperCase()];
      if (st && !st.dob && s.dob) {
        out.dobs++;
        if (!dryRun) st.dob = s.dob;
      }
    });

    (src.sessions || []).forEach(function (ses) {
      var recs = (src.attendance && src.attendance[ses.id]) || {};
      var bonus = (src.bonus && src.bonus[ses.id]) || {};
      if (!Object.keys(recs).length && !Object.keys(bonus).length) return;
      // Khớp theo ngày học trước: thêm/bớt buổi làm số thứ tự lệch nhưng ngày vẫn đúng.
      var sameDate = (cls.sessions || []).filter(function (t) { return t && t.date === ses.date; });
      var target = sameDate.find(function (t) { return t.id === ses.id; }) ||
        sameDate.find(function (t) { return t.title === ses.title; }) ||
        (sameDate.length === 1 ? sameDate[0] : null);
      if (!target) { out.unmatchedSessions.push(ses.title + ' (' + ses.date + ')'); return; }

      var curA = (cls.attendance && cls.attendance[target.id]) || {};
      var curB = (cls.bonus && cls.bonus[target.id]) || {};
      var addA = 0;
      var addB = 0;
      Object.keys(recs).forEach(function (key) {
        var st = byMssv[key.toUpperCase()];
        if (!st) { missing[key] = true; return; }
        if (curA[st.mssv]) { out.kept++; return; }
        addA++;
        if (dryRun) return;
        if (!cls.attendance) cls.attendance = {};
        if (!cls.attendance[target.id]) cls.attendance[target.id] = {};
        cls.attendance[target.id][st.mssv] = Object.assign({}, recs[key]);
      });
      Object.keys(bonus).forEach(function (key) {
        var st = byMssv[key.toUpperCase()];
        if (!st || !has(bonus[key]) || has(curB[st.mssv])) return;
        addB++;
        if (dryRun) return;
        if (!cls.bonus) cls.bonus = {};
        if (!cls.bonus[target.id]) cls.bonus[target.id] = {};
        cls.bonus[target.id][st.mssv] = bonus[key];
      });
      out.records += addA;
      out.bonus += addB;
      if (addA || addB) out.sessions.push({ title: target.title, date: target.date, records: addA, bonus: addB });
    });
    out.notInClass = Object.keys(missing);
    return out;
  }

  function clearSessionAttendance(cls, sessionId) {
    if (!cls || !sessionId) return;
    if (!cls.attendance || typeof cls.attendance !== 'object') cls.attendance = {};
    cls.attendance[sessionId] = {};
  }

  return {
    normalizeVi: normalizeVi,
    parseBonus: parseBonus,
    formatBonus: formatBonus,
    parseDdMmYyyy: parseDdMmYyyy,
    formatDdMmYyyy: formatDdMmYyyy,
    generateWeeklySessions: generateWeeklySessions,
    normalizeClassRecord: normalizeClassRecord,
    namesMatch: namesMatch,
    recordStudentCheckin: recordStudentCheckin,
    toggleManualAttendance: toggleManualAttendance,
    setAttendanceNote: setAttendanceNote,
    setSessionBonus: setSessionBonus,
    markRemainingAbsent: markRemainingAbsent,
    markAllPresent: markAllPresent,
    clearSessionAttendance: clearSessionAttendance,
    addStudentToClass: addStudentToClass,
    parseAttendanceExport: parseAttendanceExport,
    restoreMissingAttendance: restoreMissingAttendance
  };
});
