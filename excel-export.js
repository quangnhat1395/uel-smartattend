/**
 * UEL SmartAttend - Bộ chuẩn bị dữ liệu xuất Excel (.xlsx) & CSV điểm danh.
 *
 * Chứa toàn bộ logic tạo bảng tổng hợp điểm danh (DiemDanh), bảng cấu hình
 * (CauHinh), chuẩn hoá tên file xuất, sinh nội dung CSV (UTF-8 BOM, RFC-4180)
 * và đóng gói byte .xlsx qua UELXlsx.
 *
 * Có thể nạp bằng <script> (window.UELExcelExport) hoặc require() trong Node.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    var api = factory();
    if (root) root.UELExcelExport = api;
    if (typeof window !== 'undefined' && window) window.UELExcelExport = api;
  }
})(typeof self !== 'undefined' ? self : (typeof window !== 'undefined' ? window : this), function () {
  'use strict';

  var STATUS_EXPORT_LABELS = {
    P: 'Có mặt',
    L: 'Đi trễ',
    E: 'Vắng có phép',
    A: 'Vắng không phép'
  };

  function sanitizeExportFileName(classCode, dateStr) {
    var safeCode = String(classCode || 'Lop').replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Lop';
    var day = dateStr || new Date().toISOString().slice(0, 10);
    return 'DiemDanh_' + safeCode + '_' + day;
  }

  function resolveQrSettings(settings) {
    var cfg = settings || {};
    var qrRotateSec = (cfg.qrRotateSec !== undefined && cfg.qrRotateSec !== null) ? cfg.qrRotateSec : 5;
    var qrFillSec = (cfg.qrFillSec !== undefined && cfg.qrFillSec !== null) ? cfg.qrFillSec : 45;
    var allowUnknownCheckin = cfg.allowUnknownCheckin !== undefined
      ? Boolean(cfg.allowUnknownCheckin)
      : Boolean(cfg.allowUnknown);
    return {
      qrRotateSec: qrRotateSec,
      qrFillSec: qrFillSec,
      allowUnknownCheckin: allowUnknownCheckin
    };
  }

  function buildAttendanceExportRows(cls, settings) {
    var c = cls || {};
    var cfg = resolveQrSettings(settings);
    var sessions = Array.isArray(c.sessions) ? c.sessions : [];
    var students = Array.isArray(c.students) ? c.students : [];
    var attendance = c.attendance || {};
    var bonusMap = c.bonus || {};

    var sessionCols = sessions.map(function (s) {
      var title = (s && s.title !== undefined && s.title !== null) ? s.title : '';
      var date = (s && s.date !== undefined && s.date !== null) ? s.date : '';
      return title + ' (' + date + ')';
    });

    var headerRow = ['STT', 'Mã SV', 'Lớp SV', 'Họ lót', 'Tên', 'Ngày sinh']
      .concat(sessionCols, [
        'Có mặt',
        'Đi trễ',
        'Vắng có phép',
        'Vắng không phép',
        'Tổng điểm cộng',
        'Điểm chuyên cần (10)',
        'Ghi chú'
      ]);

    var aoa = [
      [c.university || 'TRƯỜNG ĐẠI HỌC KINH TẾ - LUẬT', '', '', '', 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM'],
      ['PHÒNG ĐÀO TẠO', '', '', '', 'Độc lập - Tự do - Hạnh phúc'],
      ['BẢNG TỔNG HỢP ĐIỂM DANH & ĐIỂM QUÁ TRÌNH SINH VIÊN'],
      [
        'Học kỳ: ' + (c.semester || 'HK02'),
        'Năm học: ' + (c.academicYear || '2026-2027'),
        'Khóa: ' + (c.cohort || 'Khóa 26'),
        'Hệ: ' + (c.programType || 'Chính quy')
      ],
      [
        'Học phần: ' + (c.courseName || ''),
        '',
        'Lớp học phần: ' + (c.classCode || ''),
        'Lịch học: ' + (c.dayOfWeek || '') + ', ' + (c.periods || '') + ', ' + (c.room || '')
      ],
      [
        'Cấu hình QR: đổi mỗi ' + cfg.qrRotateSec + ' giây',
        '',
        'Thời gian SV điền Họ tên & MSSV: ' + cfg.qrFillSec + ' giây'
      ],
      [],
      headerRow
    ];

    students.forEach(function (st) {
      if (!st) return;
      var countP = 0;
      var countL = 0;
      var countE = 0;
      var countA = 0;
      var notes = [];

      var sessionVals = sessions.map(function (s) {
        var sessionAtt = (s && attendance[s.id]) || {};
        var rec = sessionAtt[st.mssv];
        if (!rec) return '';
        if (rec.note) notes.push(s.title + ': ' + rec.note);
        if (rec.status === 'P') { countP += 1; return STATUS_EXPORT_LABELS.P; }
        if (rec.status === 'L') { countL += 1; return STATUS_EXPORT_LABELS.L; }
        if (rec.status === 'E') { countE += 1; return STATUS_EXPORT_LABELS.E; }
        if (rec.status === 'A') { countA += 1; return STATUS_EXPORT_LABELS.A; }
        return '';
      });

      var rawScore = 10 - (countA * 1.0 + countL * 0.3 + countE * 0.2);
      var score10 = Math.max(0, Math.min(10, rawScore)).toFixed(1);

      var totalBonus = 0;
      sessions.forEach(function (s) {
        var sessionBonus = (s && bonusMap[s.id]) || {};
        var b = sessionBonus[st.mssv];
        if (b !== undefined && b !== null && b !== '' && typeof b !== 'boolean') {
          var n = Number(b);
          if (isFinite(n)) totalBonus += n;
        }
      });
      totalBonus = Math.round(totalBonus * 100) / 100;

      aoa.push(
        [
          st.stt !== undefined && st.stt !== null ? st.stt : '',
          st.mssv !== undefined && st.mssv !== null ? st.mssv : '',
          st.classSv !== undefined && st.classSv !== null ? st.classSv : '',
          st.firstName !== undefined && st.firstName !== null ? st.firstName : '',
          st.lastName !== undefined && st.lastName !== null ? st.lastName : '',
          st.dob !== undefined && st.dob !== null ? st.dob : ''
        ].concat(sessionVals, [
          countP,
          countL,
          countE,
          countA,
          totalBonus,
          Number(score10),
          notes.join('; ')
        ])
      );
    });

    return aoa;
  }

  function buildConfigSheetRows(cls, settings, exportedAtStr) {
    var c = cls || {};
    var cfg = resolveQrSettings(settings);
    var exportedAt = exportedAtStr || new Date().toLocaleString('vi-VN');

    return [
      ['Cấu hình điểm danh', 'Giá trị'],
      ['Chu kỳ đổi mã QR (giây)', cfg.qrRotateSec],
      ['Thời gian SV điền Họ tên & MSSV (giây)', cfg.qrFillSec],
      ['Cho phép MSSV ngoài danh sách', cfg.allowUnknownCheckin ? 'Có' : 'Không'],
      ['Lớp học phần', c.classCode !== undefined && c.classCode !== null ? c.classCode : ''],
      ['Học phần', c.courseName !== undefined && c.courseName !== null ? c.courseName : ''],
      ['Xuất lúc', exportedAt]
    ];
  }

  function buildExportSheets(cls, settings, exportedAtStr) {
    return [
      { name: 'DiemDanh', rows: buildAttendanceExportRows(cls, settings) },
      { name: 'CauHinh', rows: buildConfigSheetRows(cls, settings, exportedAtStr) }
    ];
  }

  function buildCsvContent(rows) {
    var list = Array.isArray(rows) ? rows : [];
    return '\uFEFF' + list.map(function (row) {
      var cells = Array.isArray(row) ? row : [];
      return cells.map(function (cell) {
        return '"' + String(cell == null ? '' : cell).replace(/"/g, '""') + '"';
      }).join(',');
    }).join('\r\n');
  }

  function buildClassWorkbookBytes(cls, settings, xlsxWriter, exportedAtStr) {
    var writer = xlsxWriter ||
      (typeof self !== 'undefined' && self && self.UELXlsx) ||
      (typeof window !== 'undefined' && window && window.UELXlsx) ||
      (typeof globalThis !== 'undefined' && globalThis && globalThis.UELXlsx) ||
      (typeof require === 'function' ? require('./xlsx-writer.js') : null);
    if (!writer || typeof writer.buildWorkbookBytes !== 'function') {
      throw new Error('Không tìm thấy bộ ghi Excel (UELXlsx).');
    }
    return writer.buildWorkbookBytes(buildExportSheets(cls, settings, exportedAtStr));
  }

  return {
    STATUS_EXPORT_LABELS: STATUS_EXPORT_LABELS,
    sanitizeExportFileName: sanitizeExportFileName,
    buildAttendanceExportRows: buildAttendanceExportRows,
    buildConfigSheetRows: buildConfigSheetRows,
    buildExportSheets: buildExportSheets,
    buildCsvContent: buildCsvContent,
    buildClassWorkbookBytes: buildClassWorkbookBytes
  };
});
