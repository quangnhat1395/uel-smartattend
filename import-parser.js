/**
 * UEL SmartAttend - Bộ đọc danh sách lớp từ Excel (.xlsx) / CSV.
 *
 * Đặc điểm:
 *  - Đọc được CSV (dấu phẩy, chấm phẩy, tab) có BOM, ô có xuống dòng.
 *  - Đọc trực tiếp .xlsx ngay cả khi KHÔNG có mạng / không có thư viện ngoài:
 *    tự giải nén ZIP và đọc XML của Excel (sharedStrings, styles, worksheets).
 *  - Tự nhận diện dòng tiêu đề theo nhiều kiểu file khác nhau:
 *      STT | Mã SV | Lớp SV | Họ lót | Tên | Ngày sinh   (mẫu của trường)
 *      STT | MSSV | Họ và tên | Lớp | Ngày sinh
 *      MSSV | Họ tên
 *      ... hoặc file không có dòng tiêu đề.
 *  - Tự đọc thông tin học phần: học kỳ, năm học, khóa, hệ, tên học phần,
 *    lớp học phần, thời gian bắt đầu/kết thúc, thứ, tiết, phòng.
 *  - Nếu file có nhiều sheet, tự chọn sheet có nhiều sinh viên nhất.
 *
 * Có thể nạp bằng <script> (window.UELImport) hoặc require() trong Node để test.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('zlib'));
  } else {
    root.UELImport = factory(null);
  }
})(typeof self !== 'undefined' ? self : this, function (nodeZlib) {
  'use strict';

  // ================== TIỆN ÍCH CHUỖI / NGÀY ==================
  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function normalizeVi(value) {
    return String(value == null ? '' : value)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D');
  }

  function foldHeader(value) {
    return normalizeVi(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function formatDdMmYyyy(date) {
    return pad2(date.getDate()) + '/' + pad2(date.getMonth() + 1) + '/' + date.getFullYear();
  }

  function parseDdMmYyyy(value) {
    if (!value) return null;
    var m = String(value).trim().match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
    if (!m) return null;
    var d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    if (isNaN(d.getTime())) return null;
    return d;
  }

  function excelSerialToDateText(serial) {
    // Excel đếm ngày từ 30/12/1899 (đã bù lỗi năm 1900).
    var ms = Math.round((Number(serial) - 25569) * 86400000);
    var d = new Date(ms);
    if (isNaN(d.getTime())) return String(serial);
    return pad2(d.getUTCDate()) + '/' + pad2(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
  }

  function toDateText(value) {
    if (value === null || value === undefined || value === '') return '';
    if (Object.prototype.toString.call(value) === '[object Date]') {
      return isNaN(value.getTime()) ? '' : formatDdMmYyyy(value);
    }
    var s = String(value).replace(/\u00a0/g, ' ').trim();
    if (!s) return '';
    var dm = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
    if (dm) {
      var y = Number(dm[3]);
      if (y < 100) y += 2000;
      return pad2(Number(dm[1])) + '/' + pad2(Number(dm[2])) + '/' + y;
    }
    var iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return iso[3] + '/' + iso[2] + '/' + iso[1];
    if (/^\d{5}(\.\d+)?$/.test(s)) {
      var serial = Number(s);
      if (serial > 20000 && serial < 80000) return excelSerialToDateText(serial);
    }
    return s;
  }

  function cellText(value) {
    if (value === null || value === undefined) return '';
    if (Object.prototype.toString.call(value) === '[object Date]') {
      return isNaN(value.getTime()) ? '' : formatDdMmYyyy(value);
    }
    return String(value).replace(/\u00a0/g, ' ').trim();
  }

  function cleanName(value) {
    return cellText(value)
      .replace(/\s+/g, ' ')
      .replace(/^[\s,;.|-]+/, '')
      .replace(/[\s,;.|-]+$/, '')
      .trim();
  }

  /** MSSV hợp lệ: 4-20 ký tự chữ/số, có ít nhất 1 chữ số, không phải ngày tháng. */
  function cleanMssv(value) {
    var s = cellText(value).replace(/\s+/g, '').toUpperCase();
    if (!s) return '';
    s = s.replace(/\.0+$/, '').replace(/^'+|'+$/g, '');
    if (/^\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}$/.test(s)) return '';
    if (/^\d{4}\s*[-–]\s*\d{4}$/.test(s)) return '';
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return '';
    if (!/^[A-Z0-9][A-Z0-9._-]{3,19}$/.test(s)) return '';
    if (!/\d/.test(s)) return '';
    if (/^\d{1,3}$/.test(s)) return '';
    if (/^\d{4}$/.test(s)) return '';
    if (/^(HK|NH|KH)\d{2,4}$/.test(s)) return '';
    return s;
  }

  /** Dùng cho file không có tiêu đề: chặt hơn để tránh nhầm "HK02", "2026-2027"... */
  function likelyMssv(value) {
    var s = cleanMssv(value);
    if (!s || s.length < 5) return '';
    return s;
  }

  function isDateLike(value) {
    var s = cellText(value);
    return /^\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}$/.test(s) ||
      /^\d{5}(\.\d+)?$/.test(s) ||
      /^\d{4}-\d{2}-\d{2}/.test(s);
  }

  function splitFullName(fullName) {
    var parts = cleanName(fullName).split(' ').filter(Boolean);
    if (parts.length === 0) return { firstName: '', lastName: '' };
    if (parts.length === 1) return { firstName: '', lastName: parts[0] };
    return { firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1] };
  }

  // ================== CSV / TSV ==================
  function detectDelimiter(text) {
    var sample = String(text || '').slice(0, 6000);
    var counts = { ',': 0, ';': 0, '\t': 0 };
    var inQuotes = false;
    var lines = 0;
    for (var i = 0; i < sample.length && lines < 8; i++) {
      var ch = sample[i];
      if (ch === '"') { inQuotes = !inQuotes; continue; }
      if (ch === '\n') { if (!inQuotes) lines++; continue; }
      if (!inQuotes && counts[ch] !== undefined) counts[ch]++;
    }
    var best = ',';
    var bestCount = -1;
    Object.keys(counts).forEach(function (key) {
      if (counts[key] > bestCount) { bestCount = counts[key]; best = key; }
    });
    return best;
  }

  function parseDelimitedText(text, delimiter) {
    var delim = delimiter || detectDelimiter(text);
    var rows = [];
    var row = [];
    var value = '';
    var inQuotes = false;
    var source = String(text == null ? '' : text).replace(/^\uFEFF/, '');

    for (var i = 0; i < source.length; i++) {
      var ch = source[i];
      var next = source[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') { value += '"'; i++; }
        else if (ch === '"') { inQuotes = false; }
        else { value += ch; }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === delim) {
        row.push(value.trim());
        value = '';
      } else if (ch === '\r') {
        if (next === '\n') i++;
        row.push(value.trim());
        rows.push(row);
        row = [];
        value = '';
      } else if (ch === '\n') {
        row.push(value.trim());
        rows.push(row);
        row = [];
        value = '';
      } else {
        value += ch;
      }
    }
    if (value !== '' || row.length > 0) {
      row.push(value.trim());
      rows.push(row);
    }
    return rows;
  }

  function sheetsFromText(text, name) {
    var source = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    var delimiter = null;
    var sep = source.match(/^sep=(.)\r?\n/i);
    if (sep) {
      delimiter = sep[1] === 't' ? '\t' : sep[1];
      source = source.slice(sep[0].length);
    }
    return [{ name: name || 'CSV', rows: parseDelimitedText(source, delimiter) }];
  }

  // ================== NHẬN DIỆN TIÊU ĐỀ ==================
  function headerKind(folded) {
    if (!folded) return null;
    if (folded === 'stt' || folded === 'so tt' || folded === 'so thu tu' || folded === 'tt') return 'stt';
    if (folded === 'mssv' || folded === 'msv' ||
        /(^| )ma sv($| )/.test(folded) ||
        /(^| )ma sinh vien($| )/.test(folded) ||
        /(^| )ma so sinh vien($| )/.test(folded) ||
        /(^| )ma so($| )/.test(folded)) return 'mssv';
    if (/(^| )ho va ten dem($| )/.test(folded)) return 'hoLot';
    if (/(^| )ho (lot|dem)($| )/.test(folded) || folded === 'ho') return 'hoLot';
    if (/(^| )ho (va )?ten($| )/.test(folded) ||
        /(^| )ten sinh vien($| )/.test(folded) ||
        folded === 'fullname' || folded === 'full name') return 'fullName';
    if (folded === 'ten' || folded === 'ten goi' || folded === 'ten sv') return 'lastName';
    if (folded === 'lop' || folded === 'lop sv' || folded === 'lop sinh hoat' || folded === 'lop hanh chinh') return 'classSv';
    if (/(^| )ngay sinh($| )/.test(folded) || /(^| )nam sinh($| )/.test(folded) ||
        folded === 'dob' || folded === 'birthday') return 'dob';
    return null;
  }

  function findHeader(rows) {
    var limit = Math.min(rows.length, 60);
    for (var r = 0; r < limit; r++) {
      var row = rows[r] || [];
      var map = { stt: -1, mssv: -1, fullName: -1, hoLot: -1, lastName: -1, classSv: -1, dob: -1, rowIndex: r };
      for (var c = 0; c < row.length; c++) {
        var kind = headerKind(foldHeader(cellText(row[c])));
        if (kind && map[kind] === -1) map[kind] = c;
      }
      if (map.mssv !== -1 && (map.fullName !== -1 || (map.hoLot !== -1 && map.lastName !== -1))) {
        return map;
      }
    }
    return null;
  }

  // ================== ĐỌC THÔNG TIN HỌC PHẦN ==================
  function afterColon(raw) {
    var idx = String(raw).indexOf(':');
    if (idx < 0) idx = String(raw).indexOf('：');
    return idx >= 0 ? String(raw).slice(idx + 1).trim() : '';
  }

  function nextNonEmpty(row, start) {
    for (var k = start; k < row.length; k++) {
      var v = cellText(row[k]);
      if (v) return v;
    }
    return '';
  }

  function extractSchedule(rawCell) {
    var out = {};
    var raw = cellText(rawCell);
    if (!raw) return out;
    var parts = raw.split(/[;,]/).map(function (p) { return p.trim(); }).filter(Boolean);
    parts.forEach(function (part) {
      var f = foldHeader(part);
      if (!out.dayOfWeek && (/^(thu|chu nhat|cn)( |$)/.test(f) || /thu \d/.test(f))) out.dayOfWeek = part;
      else if (!out.periods && /tiet/.test(f)) out.periods = part;
      else if (!out.room && /phong/.test(f)) out.room = part;
    });
    var dayMatch = raw.match(/(Thứ\s*(?:2|3|4|5|6|7)|Chủ\s*nhật)/i);
    if (!out.dayOfWeek && dayMatch) out.dayOfWeek = dayMatch[0].replace(/\s+/g, ' ').trim();
    var periodMatch = raw.match(/(Tiết\s*[\d\s,\-–>→]+)/i);
    if (!out.periods && periodMatch) out.periods = periodMatch[1].trim();
    var roomMatch = raw.match(/(Phòng\s*[^,;]+)/i);
    if (!out.room && roomMatch) out.room = roomMatch[1].trim();

    var dm = raw.match(/(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{4})\s*(?:->|→|-|đến|den)\s*(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{4})/i);
    if (dm) {
      out.startDate = toDateText(dm[1]);
      out.endDate = toDateText(dm[2]);
    }
    return out;
  }

  function extractMeta(rows) {
    var meta = {
      university: '',
      semester: '',
      academicYear: '',
      cohort: '',
      programType: '',
      courseName: '',
      classCode: '',
      startDate: '',
      endDate: '',
      dayOfWeek: '',
      periods: '',
      room: '',
      rawScheduleLine: ''
    };

    var labelMap = [
      ['hoc ky', 'semester'],
      ['nam hoc', 'academicYear'],
      ['khoa hoc', 'cohort'],
      ['he', 'programType'],
      ['hoc phan', 'courseName'],
      ['mon hoc', 'courseName'],
      ['ten hoc phan', 'courseName'],
      ['lop hoc phan', 'classCode'],
      ['ma lop', 'classCode'],
      ['lop', 'classCode']
    ];

    for (var r = 0; r < rows.length; r++) {
      var row = rows[r] || [];
      var joined = row.map(cellText).filter(Boolean).join(' | ');
      var foldedJoined = foldHeader(joined);

      if (/dai hoc/.test(foldedJoined) && !meta.university) {
        var firstCell = '';
        for (var u = 0; u < row.length; u++) { if (cellText(row[u])) { firstCell = cellText(row[u]); break; } }
        if (firstCell) meta.university = firstCell;
      }

      for (var i = 0; i < row.length; i++) {
        var raw = cellText(row[i]);
        if (!raw) continue;
        var folded = foldHeader(raw);
        var inline = afterColon(raw);
        var value = inline || nextNonEmpty(row, i + 1);

        if (!meta.semester && /^hoc ky( |$)/.test(folded)) meta.semester = value;
        else if (!meta.academicYear && /^nam hoc( |$)/.test(folded)) meta.academicYear = value;
        else if (!meta.cohort && /^khoa hoc( |$)/.test(folded)) meta.cohort = value;
        else if (!meta.programType && /^he( |$)/.test(folded)) meta.programType = value;
        else if (!meta.classCode && /^lop hoc phan( |$)/.test(folded)) meta.classCode = value;
        else if (!meta.classCode && /^ma lop( |$)/.test(folded)) meta.classCode = value;
        else if (!meta.courseName && /^(hoc phan|mon hoc|ten hoc phan)( |$)/.test(folded)) {
          // "Học phần: 262BMA2045 - Nhập môn..." hoặc nhãn ở ô này, giá trị ở ô khác.
          meta.courseName = value;
        }
      }

      if (!meta.startDate && /(bat dau|thoi gian hoc)/.test(foldedJoined)) {
        var dates = joined.match(/\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{4}/g);
        if (dates && dates.length >= 2) {
          meta.startDate = toDateText(dates[0]);
          meta.endDate = toDateText(dates[1]);
        }
      }

      for (var c = 0; c < row.length; c++) {
        var cell = cellText(row[c]);
        var f = foldHeader(cell);
        if (!f) continue;
        if (/tiet/.test(f) && /(thu |chu nhat|thu\d)/.test(f + ' ')) {
          var sch = extractSchedule(cell);
          if (!meta.rawScheduleLine) meta.rawScheduleLine = cell;
          if (sch.dayOfWeek) meta.dayOfWeek = sch.dayOfWeek;
          if (sch.periods) meta.periods = sch.periods;
          if (sch.room) meta.room = sch.room;
          if (sch.startDate && !meta.startDate) {
            meta.startDate = sch.startDate;
            meta.endDate = sch.endDate;
          }
        }
      }
    }

    // Nếu tên học phần bị dính mã lớp, vẫn giữ nguyên chuỗi gốc để hiển thị.
    if (!meta.classCode && meta.courseName) {
      var codeMatch = String(meta.courseName).match(/\b([A-Z]{2,5}\d{3,6})\b/);
      if (codeMatch) meta.classCode = codeMatch[1];
    }

    if (meta.startDate) {
      var startDate = parseDdMmYyyy(meta.startDate);
      if (startDate && !meta.dayOfWeek) {
        var dayNames = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
        meta.dayOfWeek = dayNames[startDate.getDay()];
      }
    }
    return meta;
  }

  function buildSessions(meta) {
    var start = parseDdMmYyyy(meta.startDate);
    var end = parseDdMmYyyy(meta.endDate);
    var scheduleNote = meta.rawScheduleLine ||
      [meta.dayOfWeek, meta.periods, meta.room].filter(Boolean).join(', ');

    if (!start) {
      start = new Date();
      start.setHours(0, 0, 0, 0);
    }
    if (!end || end < start) {
      end = new Date(start.getTime() + 9 * 7 * 86400000);
    }

    var sessions = [];
    var cursor = new Date(start.getTime());
    var index = 1;
    while (cursor <= end && index <= 30) {
      sessions.push({
        id: 'buoi_' + index,
        index: index,
        title: 'Buổi ' + index,
        date: formatDdMmYyyy(cursor),
        dayOfWeek: meta.dayOfWeek || 'Thứ 4',
        note: scheduleNote
      });
      cursor.setDate(cursor.getDate() + 7);
      index++;
    }
    return sessions;
  }

  function slugify(value) {
    return normalizeVi(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'lop_hoc_phan';
  }

  // ================== ĐỌC DANH SÁCH SINH VIÊN ==================
  function parseWithHeader(rows, header) {
    var students = [];
    var seen = Object.create(null);
    var duplicates = 0;
    var missingName = 0;

    function valueAt(row, index) {
      return (index >= 0 && index < row.length) ? cellText(row[index]) : '';
    }

    for (var r = header.rowIndex + 1; r < rows.length; r++) {
      var row = rows[r] || [];
      var mssv = cleanMssv(valueAt(row, header.mssv));
      if (!mssv) continue;

      var fullName = cleanName(valueAt(row, header.fullName));
      var hoLot = cleanName(valueAt(row, header.hoLot));
      var ten = cleanName(valueAt(row, header.lastName));
      if (!fullName && (hoLot || ten)) fullName = cleanName([hoLot, ten].filter(Boolean).join(' '));
      if (!fullName) { missingName++; continue; }
      if (seen[mssv]) { duplicates++; continue; }
      seen[mssv] = true;

      if (!hoLot && !ten) {
        var split = splitFullName(fullName);
        hoLot = split.firstName;
        ten = split.lastName;
      }

      var sttText = valueAt(row, header.stt);
      var stt = /^\d{1,3}$/.test(sttText) ? Number(sttText) : students.length + 1;

      students.push({
        stt: stt,
        mssv: mssv,
        classSv: valueAt(row, header.classSv),
        firstName: hoLot,
        lastName: ten,
        fullName: fullName,
        dob: toDateText(valueAt(row, header.dob))
      });
    }
    return { students: students, duplicates: duplicates, missingName: missingName, autoHeader: false };
  }

  function looksLikeClassCode(value) {
    var s = cellText(value).replace(/\s+/g, '');
    return /^[A-Z]{1,5}\d{2,}[A-Z0-9]*$/i.test(s);
  }

  function parseHeaderless(rows) {
    var students = [];
    var seen = Object.create(null);
    var duplicates = 0;
    var missingName = 0;

    for (var r = 0; r < rows.length; r++) {
      var row = rows[r] || [];
      var cells = row.map(cellText);
      var mssvIndex = -1;
      var mssv = '';
      for (var i = 0; i < cells.length; i++) {
        mssv = likelyMssv(cells[i]);
        if (mssv) { mssvIndex = i; break; }
      }
      if (mssvIndex < 0) continue;

      var before = cells.slice(0, mssvIndex).filter(Boolean);
      var after = cells.slice(mssvIndex + 1).filter(Boolean);
      var stt = (before.length && /^\d{1,3}$/.test(before[before.length - 1])) ? Number(before[before.length - 1]) : students.length + 1;

      var dob = '';
      var rest = [];
      after.forEach(function (value) {
        if (!dob && isDateLike(value)) { dob = toDateText(value); return; }
        rest.push(value);
      });
      if (rest.length === 0) { missingName++; continue; }

      var classSv = '';
      if (rest.length >= 3 && looksLikeClassCode(rest[0]) && !isDateLike(rest[0])) {
        classSv = rest.shift();
      }
      if (rest.length === 0) { missingName++; continue; }

      var hoLot = '';
      var ten = '';
      var fullName = '';
      if (rest.length >= 3) {
        hoLot = rest[0];
        ten = rest[1];
        fullName = cleanName(hoLot + ' ' + ten);
      } else if (rest.length === 2) {
        hoLot = rest[0];
        ten = rest[1];
        fullName = cleanName(hoLot + ' ' + ten);
      } else {
        fullName = cleanName(rest[0]);
        var split = splitFullName(fullName);
        hoLot = split.firstName;
        ten = split.lastName;
      }
      if (!fullName) { missingName++; continue; }
      if (seen[mssv]) { duplicates++; continue; }
      seen[mssv] = true;

      students.push({
        stt: stt,
        mssv: mssv,
        classSv: classSv,
        firstName: hoLot,
        lastName: ten,
        fullName: fullName,
        dob: dob
      });
    }
    return { students: students, duplicates: duplicates, missingName: missingName, autoHeader: true };
  }

  function parseClassRows(rows, fileName) {
    var safeRows = [];
    for (var i = 0; i < (rows ? rows.length : 0); i++) {
      var row = rows[i];
      safeRows.push(Array.isArray(row) ? row : [row]);
    }

    var meta = extractMeta(safeRows);
    var header = findHeader(safeRows);
    var parsed = header ? parseWithHeader(safeRows, header) : parseHeaderless(safeRows);

    var baseName = String(fileName || 'Lop-Hoc-Phan').replace(/\.(xlsx|xls|csv|txt)$/i, '');
    var courseName = meta.courseName || baseName;
    var classCode = meta.classCode || '';
    if (!classCode) {
      var codeInName = String(courseName).match(/\b([A-Z]{2,5}\d{3,6})\b/);
      classCode = codeInName ? codeInName[1] : ('LHP_' + slugify(courseName));
    }
    classCode = classCode.replace(/\s+/g, '');

    var warnings = [];
    if (!header && parsed.students.length > 0) {
      warnings.push('Không thấy dòng tiêu đề chuẩn — đã tự nhận diện danh sách theo cột MSSV.');
    }
    if (parsed.missingName > 0) {
      warnings.push(parsed.missingName + ' dòng có MSSV nhưng thiếu Họ tên nên đã bỏ qua.');
    }
    if (parsed.duplicates > 0) {
      warnings.push(parsed.duplicates + ' MSSV bị trùng đã bỏ qua (giữ dòng đầu tiên).');
    }
    if (parsed.students.length === 0) {
      warnings.push('Không đọc được sinh viên nào. File cần có cột MSSV và cột Họ tên (hoặc Họ lót + Tên).');
    }
    if (!meta.startDate) {
      warnings.push('Không thấy ngày bắt đầu/kết thúc — đã tạo 10 buổi học bắt đầu từ hôm nay, thầy/cô có thể sửa lại.');
    }

    var scheduleSummary = meta.rawScheduleLine ||
      [meta.dayOfWeek, meta.periods, meta.room].filter(Boolean).join(', ');

    var cls = {
      id: 'class_' + classCode.replace(/[^a-zA-Z0-9]/g, '_').replace(/_+/g, '_'),
      university: meta.university || 'TRƯỜNG ĐẠI HỌC KINH TẾ - LUẬT',
      semester: meta.semester || 'HK02',
      academicYear: meta.academicYear || '2026-2027',
      cohort: meta.cohort || 'Khóa 26',
      programType: meta.programType || 'Chính quy',
      courseName: courseName,
      classCode: classCode,
      startDate: meta.startDate || '',
      endDate: meta.endDate || '',
      dayOfWeek: meta.dayOfWeek || 'Thứ 4',
      periods: meta.periods || 'Tiết 1->3',
      room: meta.room || '',
      rawScheduleLine: scheduleSummary,
      students: parsed.students,
      sessions: buildSessions(meta),
      attendance: {},
      bonus: {}
    };

    return {
      ok: parsed.students.length > 0,
      cls: cls,
      warnings: warnings,
      stats: {
        imported: parsed.students.length,
        duplicates: parsed.duplicates,
        missingName: parsed.missingName,
        autoHeader: parsed.autoHeader
      }
    };
  }

  /**
   * Nhận nhiều sheet (mỗi sheet là {name, rows}), chọn sheet có nhiều SV nhất.
   * Trả về { ok, cls, warnings, stats, sheetName }.
   */
  function parseClassSheets(sheets, fileName) {
    var list = Array.isArray(sheets) ? sheets.filter(function (s) { return s && Array.isArray(s.rows); }) : [];
    if (list.length === 0) {
      return {
        ok: false,
        cls: null,
        warnings: ['Không đọc được nội dung file. Hãy kiểm tra lại file Excel/CSV.'],
        stats: { imported: 0, duplicates: 0, missingName: 0 },
        sheetName: ''
      };
    }

    var best = null;
    var firstAttempt = null;
    list.forEach(function (sheet) {
      var result = parseClassRows(sheet.rows, fileName);
      result.sheetName = sheet.name || '';
      if (!firstAttempt) firstAttempt = result;
      if (!best || result.stats.imported > best.stats.imported) best = result;
    });

    if (!best || best.stats.imported === 0) {
      return firstAttempt;
    }
    if (list.length > 1) {
      best.warnings.unshift('Đã chọn sheet "' + best.sheetName + '" (' + best.stats.imported + ' SV) trong ' + list.length + ' sheet của file.');
    }
    return best;
  }

  // ================== ĐỌC .XLSX KHÔNG CẦN THƯ VIỆN NGOÀI ==================
  function toUint8Array(buffer) {
    if (buffer instanceof Uint8Array) return buffer;
    if (buffer instanceof ArrayBuffer) return new Uint8Array(buffer);
    if (buffer && buffer.buffer instanceof ArrayBuffer) {
      return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    }
    throw new Error('Dữ liệu file không hợp lệ.');
  }

  function utf8Decode(bytes) {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-8').decode(bytes);
    }
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(out));
  }

  function decodeXml(value) {
    return String(value)
      .replace(/&#x([0-9a-f]+);/gi, function (_, hex) { return String.fromCodePoint(parseInt(hex, 16)); })
      .replace(/&#(\d+);/g, function (_, dec) { return String.fromCodePoint(parseInt(dec, 10)); })
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  function stripTags(value) {
    return String(value).replace(/<[^>]*>/g, '');
  }

  function inflateRawBytes(data) {
    if (nodeZlib && typeof nodeZlib.inflateRawSync === 'function') {
      try {
        return Promise.resolve(new Uint8Array(nodeZlib.inflateRawSync(data)));
      } catch (err) {
        return Promise.reject(err);
      }
    }
    if (typeof DecompressionStream === 'function') {
      try {
        var stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Response(stream).arrayBuffer().then(function (buf) { return new Uint8Array(buf); });
      } catch (err) {
        return Promise.reject(err);
      }
    }
    return Promise.reject(new Error('Trình duyệt chưa hỗ trợ đọc trực tiếp .xlsx. Hãy mở file bằng Excel và lưu thành .csv.'));
  }

  function findZipEnd(bytes) {
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var min = Math.max(0, bytes.length - 65557);
    for (var i = bytes.length - 22; i >= min; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) return i;
    }
    return -1;
  }

  function readZipEntries(bytes) {
    var eocd = findZipEnd(bytes);
    if (eocd < 0) throw new Error('File .xlsx không hợp lệ (không tìm thấy cấu trúc ZIP).');
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var count = dv.getUint16(eocd + 10, true);
    var cdOffset = dv.getUint32(eocd + 16, true);
    if (count === 0xffff || cdOffset === 0xffffffff) {
      throw new Error('File .xlsx quá lớn hoặc dùng định dạng ZIP64 chưa hỗ trợ.');
    }
    var entries = Object.create(null);
    var p = cdOffset;
    for (var i = 0; i < count; i++) {
      if (p + 46 > bytes.length || dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true);
      var compSize = dv.getUint32(p + 20, true);
      var uncompSize = dv.getUint32(p + 24, true);
      var nameLen = dv.getUint16(p + 28, true);
      var extraLen = dv.getUint16(p + 30, true);
      var commentLen = dv.getUint16(p + 32, true);
      var localOffset = dv.getUint32(p + 42, true);
      var name = utf8Decode(bytes.subarray(p + 46, p + 46 + nameLen));
      entries[name] = { method: method, compSize: compSize, uncompSize: uncompSize, localOffset: localOffset };
      p += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  function readZipEntry(bytes, entry) {
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var offset = entry.localOffset;
    if (offset + 30 > bytes.length || dv.getUint32(offset, true) !== 0x04034b50) {
      return Promise.reject(new Error('File .xlsx bị hỏng (ZIP local header không hợp lệ).'));
    }
    var nameLen = dv.getUint16(offset + 26, true);
    var extraLen = dv.getUint16(offset + 28, true);
    var start = offset + 30 + nameLen + extraLen;
    var data = bytes.subarray(start, start + entry.compSize);
    if (entry.method === 0) return Promise.resolve(data);
    if (entry.method === 8) return inflateRawBytes(data);
    return Promise.reject(new Error('Kiểu nén trong file .xlsx chưa hỗ trợ (method ' + entry.method + ').'));
  }

  async function readZipText(bytes, entries, name) {
    var entry = entries[name];
    if (!entry) return '';
    var data = await readZipEntry(bytes, entry);
    return utf8Decode(data);
  }

  function readTagValue(xml, tag) {
    var m = String(xml).match(new RegExp('<' + tag + '\\b[^>]*>([\\s\\S]*?)<\\/' + tag + '>', 'i'));
    return m ? decodeXml(stripTags(m[1])) : '';
  }

  function parseSharedStrings(xml) {
    var out = [];
    var re = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    var m;
    while ((m = re.exec(xml))) {
      var text = '';
      var tr = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
      var tm;
      while ((tm = tr.exec(m[1]))) text += decodeXml(stripTags(tm[1]));
      out.push(text);
    }
    return out;
  }

  function isDateFormat(numFmtId, customFormats) {
    var builtin = [14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58];
    if (builtin.indexOf(numFmtId) >= 0) return true;
    var code = customFormats[numFmtId];
    if (!code) return false;
    var cleaned = String(code).replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '');
    return /[dmy]/i.test(cleaned) && !/^[#0.,%\s-]+$/.test(cleaned);
  }

  function parseDateStyles(xml) {
    var custom = Object.create(null);
    var re = /<numFmt\b([^>]*?)\/?>/g;
    var m;
    while ((m = re.exec(xml))) {
      var idM = /numFmtId="(\d+)"/.exec(m[1]);
      var codeM = /formatCode="([^"]*)"/.exec(m[1]);
      if (idM && codeM) custom[Number(idM[1])] = decodeXml(codeM[1]);
    }
    var styles = [];
    var block = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml);
    if (block) {
      var xfRe = /<xf\b([^>]*?)(?:\/>|>[\s\S]*?<\/xf>)/g;
      while ((m = xfRe.exec(block[1]))) {
        var numM = /numFmtId="(\d+)"/.exec(m[1]);
        styles.push(isDateFormat(numM ? Number(numM[1]) : 0, custom));
      }
    }
    return styles;
  }

  function columnToIndex(letters) {
    var n = 0;
    for (var i = 0; i < letters.length; i++) {
      n = n * 26 + (letters.charCodeAt(i) - 64);
    }
    return n - 1;
  }

  function parseSheetXml(xml, sharedStrings, dateStyles) {
    var rows = [];
    var rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
    var rm;
    while ((rm = rowRe.exec(xml))) {
      var rowNum = Number((/r="(\d+)"/.exec(rm[1]) || [])[1] || (rows.length + 1));
      var cells = [];
      var cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      var cm;
      while ((cm = cellRe.exec(rm[2]))) {
        var attrs = cm[1] || '';
        var inner = cm[2] || '';
        var ref = /r="([A-Z]+)(\d+)"/.exec(attrs);
        var col = ref ? columnToIndex(ref[1]) : cells.length;
        var type = (/t="([^"]+)"/.exec(attrs) || [])[1] || '';
        var styleIndex = Number((/s="(\d+)"/.exec(attrs) || [])[1] || 0);
        var value = '';

        if (type === 's') {
          var idx = Number(readTagValue(inner, 'v'));
          value = sharedStrings[idx] !== undefined ? sharedStrings[idx] : '';
        } else if (type === 'inlineStr') {
          value = readTagValue(inner, 't');
        } else if (type === 'str') {
          value = readTagValue(inner, 'v');
        } else if (type === 'b') {
          value = readTagValue(inner, 'v') === '1' ? 'TRUE' : 'FALSE';
        } else if (type === 'e') {
          value = '';
        } else if (type === 'd') {
          value = toDateText(readTagValue(inner, 'v'));
        } else {
          value = readTagValue(inner, 'v');
          if (value !== '' && dateStyles[styleIndex] && /^\d+(\.\d+)?$/.test(value)) {
            value = excelSerialToDateText(Number(value));
          }
        }
        cells[col] = value;
      }
      rows[rowNum - 1] = cells;
    }
    return rows;
  }

  function naturalSheetSort(a, b) {
    var na = Number((a.match(/(\d+)\.xml$/) || [])[1] || 0);
    var nb = Number((b.match(/(\d+)\.xml$/) || [])[1] || 0);
    return na - nb;
  }

  async function sheetsFromXlsxBuffer(buffer) {
    var bytes = toUint8Array(buffer);
    var entries = readZipEntries(bytes);
    if (!entries['xl/workbook.xml']) {
      throw new Error('File không phải bảng tính .xlsx hợp lệ.');
    }

    var sharedStrings = [];
    if (entries['xl/sharedStrings.xml']) {
      sharedStrings = parseSharedStrings(await readZipText(bytes, entries, 'xl/sharedStrings.xml'));
    }

    var dateStyles = [];
    if (entries['xl/styles.xml']) {
      dateStyles = parseDateStyles(await readZipText(bytes, entries, 'xl/styles.xml'));
    }

    var sheetNames = [];
    try {
      var workbookXml = await readZipText(bytes, entries, 'xl/workbook.xml');
      var namesBlock = (/<sheets\b[^>]*>([\s\S]*?)<\/sheets>/.exec(workbookXml) || [])[1] || '';
      var nameRe = /<sheet\b[^>]*?name="([^"]*)"/g;
      var nm;
      while ((nm = nameRe.exec(namesBlock))) sheetNames.push(decodeXml(nm[1]));
    } catch (_) { /* dùng tên mặc định */ }

    var sheetFiles = Object.keys(entries)
      .filter(function (name) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(name); })
      .sort(naturalSheetSort)
      .slice(0, 6);

    if (sheetFiles.length === 0) {
      throw new Error('File .xlsx không có sheet dữ liệu nào.');
    }

    var sheets = [];
    for (var i = 0; i < sheetFiles.length; i++) {
      var xml = await readZipText(bytes, entries, sheetFiles[i]);
      sheets.push({
        name: sheetNames[i] || ('Sheet ' + (i + 1)),
        rows: parseSheetXml(xml, sharedStrings, dateStyles)
      });
    }
    return sheets;
  }

  /** Dùng khi có sẵn SheetJS (window.XLSX) — đọc tất cả sheet. */
  function sheetsFromSheetJs(XLSX, workbook) {
    if (!XLSX || !workbook || !workbook.SheetNames) return [];
    return workbook.SheetNames.map(function (name) {
      var rows = XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: '', raw: true });
      return { name: name, rows: rows };
    });
  }

  return {
    normalizeVi: normalizeVi,
    foldHeader: foldHeader,
    parseDdMmYyyy: parseDdMmYyyy,
    formatDdMmYyyy: formatDdMmYyyy,
    parseDelimitedText: parseDelimitedText,
    detectDelimiter: detectDelimiter,
    sheetsFromText: sheetsFromText,
    sheetsFromSheetJs: sheetsFromSheetJs,
    sheetsFromXlsxBuffer: sheetsFromXlsxBuffer,
    parseClassRows: parseClassRows,
    parseClassSheets: parseClassSheets,
    cleanMssv: cleanMssv,
    cleanName: cleanName
  };
});
