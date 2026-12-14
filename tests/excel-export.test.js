'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ExcelExport = require('../excel-export.js');
const UELXlsx = require('../xlsx-writer.js');
const UELImport = require('../import-parser.js');

function createSampleClass() {
  return {
    id: 'class_262BMA204501',
    university: 'TRƯỜNG ĐẠI HỌC KINH TẾ - LUẬT',
    semester: 'HK02',
    academicYear: '2026-2027',
    cohort: 'Khóa 26',
    programType: 'Chính quy',
    courseName: 'Toán kinh tế nâng cao',
    classCode: '262BMA204501',
    dayOfWeek: 'Thứ 4',
    periods: 'Tiết 1->3',
    room: 'Phòng B1.302',
    sessions: [
      { id: 'buoi_1', index: 1, title: 'Buổi 1', date: '04/03/2026' },
      { id: 'buoi_2', index: 2, title: 'Buổi 2', date: '11/03/2026' },
      { id: 'buoi_3', index: 3, title: 'Buổi 3', date: '18/03/2026' },
      { id: 'buoi_4', index: 4, title: 'Buổi 4', date: '25/03/2026' }
    ],
    students: [
      {
        stt: 1,
        mssv: 'K264010001',
        classSv: 'K26401',
        firstName: 'Nguyễn Văn',
        lastName: 'An',
        fullName: 'Nguyễn Văn An',
        dob: '15/08/2008'
      },
      {
        stt: 2,
        mssv: 'K264010002',
        classSv: 'K26401',
        firstName: 'Trần Thị Bích',
        lastName: 'Đào',
        fullName: 'Trần Thị Bích Đào',
        dob: '22/11/2008'
      },
      {
        stt: 3,
        mssv: 'K264010003',
        classSv: 'K26402',
        firstName: 'Lê Hoàng',
        lastName: 'Đạt',
        fullName: 'Lê Hoàng Đạt',
        dob: '03/01/2008'
      }
    ],
    attendance: {
      buoi_1: {
        K264010001: { status: 'P', time: '07:31:00', note: 'Phát biểu tốt' },
        K264010002: { status: 'L', time: '07:50:00', note: 'Kẹt xe' },
        K264010003: { status: 'A', time: '09:00:00', note: '' }
      },
      buoi_2: {
        K264010001: { status: 'P', time: '07:30:00', note: '' },
        K264010002: { status: 'E', time: '07:00:00', note: 'Có giấy phép bệnh viện' },
        K264010003: { status: 'A', time: '09:00:00', note: 'Nghỉ không báo' }
      },
      buoi_3: {
        K264010001: { status: 'P', time: '07:29:00', note: 'Chữa bài tập' },
        K264010002: { status: 'P', time: '07:32:00', note: '' }
        // K264010003 chưa điểm danh ở buổi 3
      },
      buoi_4: {
        K264010001: { status: 'P', time: '07:30:00', note: '' },
        K264010002: { status: 'A', time: '09:00:00', note: '' }
      }
    },
    bonus: {
      buoi_1: { K264010001: 0.1, K264010002: 0.5 },
      buoi_2: { K264010001: 0.2 },
      buoi_3: { K264010001: 1.25, K264010002: null, K264010003: '' }
    }
  };
}

/**
 * Chuẩn hoá dòng để so sánh round-trip giữa mảng gốc (có số, chuỗi rỗng cuối dòng)
 * và kết quả giải mã từ sheetsFromXlsxBuffer (mọi ô là chuỗi, ô trống là undefined).
 */
function normalizeRowForComparison(row) {
  if (!Array.isArray(row)) return [];
  const mapped = [];
  for (let i = 0; i < row.length; i++) {
    const val = row[i];
    mapped.push(val === undefined || val === null ? '' : String(val));
  }
  while (mapped.length > 0 && mapped[mapped.length - 1] === '') {
    mapped.pop();
  }
  return mapped;
}

describe('excel-export.js', () => {
  it('exports STATUS_EXPORT_LABELS with exact Vietnamese labels', () => {
    assert.deepEqual(ExcelExport.STATUS_EXPORT_LABELS, {
      P: 'Có mặt',
      L: 'Đi trễ',
      E: 'Vắng có phép',
      A: 'Vắng không phép'
    });
  });

  describe('sanitizeExportFileName', () => {
    it('keeps valid alphanumeric, hyphen, and underscore characters', () => {
      assert.equal(
        ExcelExport.sanitizeExportFileName('262BMA2045_N01-A', '2026-03-25'),
        'DiemDanh_262BMA2045_N01-A_2026-03-25'
      );
    });

    it('replaces spaces, slashes, colons, and Vietnamese characters with single underscores', () => {
      assert.equal(
        ExcelExport.sanitizeExportFileName('Lớp 262/BMA:2045*?<>|', '2026-04-01'),
        'DiemDanh_L_p_262_BMA_2045__2026-04-01'
      );
    });

    it('falls back to Lop when classCode is empty, null, or undefined', () => {
      assert.equal(ExcelExport.sanitizeExportFileName('', '2026-05-10'), 'DiemDanh_Lop_2026-05-10');
      assert.equal(ExcelExport.sanitizeExportFileName(null, '2026-05-10'), 'DiemDanh_Lop_2026-05-10');
      assert.equal(ExcelExport.sanitizeExportFileName(undefined, '2026-05-10'), 'DiemDanh_Lop_2026-05-10');
    });

    it('defaults dateStr to ISO YYYY-MM-DD when omitted', () => {
      const result = ExcelExport.sanitizeExportFileName('262BMA');
      assert.match(result, /^DiemDanh_262BMA_\d{4}-\d{2}-\d{2}$/);
    });
  });

  describe('buildAttendanceExportRows', () => {
    it('builds exact 8 header/metadata rows and student summary rows', () => {
      const cls = createSampleClass();
      const rows = ExcelExport.buildAttendanceExportRows(cls, { qrRotateSec: 10, qrFillSec: 60 });

      assert.equal(rows.length, 8 + 3);

      assert.deepEqual(rows[0], [
        'TRƯỜNG ĐẠI HỌC KINH TẾ - LUẬT', '', '', '', 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM'
      ]);
      assert.deepEqual(rows[1], [
        'PHÒNG ĐÀO TẠO', '', '', '', 'Độc lập - Tự do - Hạnh phúc'
      ]);
      assert.deepEqual(rows[2], [
        'BẢNG TỔNG HỢP ĐIỂM DANH & ĐIỂM QUÁ TRÌNH SINH VIÊN'
      ]);
      assert.deepEqual(rows[3], [
        'Học kỳ: HK02', 'Năm học: 2026-2027', 'Khóa: Khóa 26', 'Hệ: Chính quy'
      ]);
      assert.deepEqual(rows[4], [
        'Học phần: Toán kinh tế nâng cao',
        '',
        'Lớp học phần: 262BMA204501',
        'Lịch học: Thứ 4, Tiết 1->3, Phòng B1.302'
      ]);
      assert.deepEqual(rows[5], [
        'Cấu hình QR: đổi mỗi 10 giây',
        '',
        'Thời gian SV điền Họ tên & MSSV: 60 giây'
      ]);
      assert.deepEqual(rows[6], []);
      assert.deepEqual(rows[7], [
        'STT', 'Mã SV', 'Lớp SV', 'Họ lót', 'Tên', 'Ngày sinh',
        'Buổi 1 (04/03/2026)', 'Buổi 2 (11/03/2026)', 'Buổi 3 (18/03/2026)', 'Buổi 4 (25/03/2026)',
        'Có mặt', 'Đi trễ', 'Vắng có phép', 'Vắng không phép',
        'Tổng điểm cộng', 'Điểm chuyên cần (10)', 'Ghi chú'
      ]);

      // Student 1: 4P, bonus 0.1 + 0.2 + 1.25 = 1.55, score 10, 2 notes
      assert.deepEqual(rows[8], [
        1, 'K264010001', 'K26401', 'Nguyễn Văn', 'An', '15/08/2008',
        'Có mặt', 'Có mặt', 'Có mặt', 'Có mặt',
        4, 0, 0, 0,
        1.55, 10,
        'Buổi 1: Phát biểu tốt; Buổi 3: Chữa bài tập'
      ]);

      // Student 2: 1P, 1L (-0.3), 1E (-0.2), 1A (-1.0) => 10 - 1.5 = 8.5, bonus 0.5
      assert.deepEqual(rows[9], [
        2, 'K264010002', 'K26401', 'Trần Thị Bích', 'Đào', '22/11/2008',
        'Đi trễ', 'Vắng có phép', 'Có mặt', 'Vắng không phép',
        1, 1, 1, 1,
        0.5, 8.5,
        'Buổi 1: Kẹt xe; Buổi 2: Có giấy phép bệnh viện'
      ]);

      // Student 3: 2A (-2.0), 2 unchecked => score 8.0, bonus 0, 1 non-empty note
      assert.deepEqual(rows[10], [
        3, 'K264010003', 'K26402', 'Lê Hoàng', 'Đạt', '03/01/2008',
        'Vắng không phép', 'Vắng không phép', '', '',
        0, 0, 0, 2,
        0, 8,
        'Buổi 2: Nghỉ không báo'
      ]);
    });

    it('uses default metadata and default QR settings (5s / 45s) when omitted', () => {
      const rows = ExcelExport.buildAttendanceExportRows({});
      assert.equal(rows[0][0], 'TRƯỜNG ĐẠI HỌC KINH TẾ - LUẬT');
      assert.deepEqual(rows[3], [
        'Học kỳ: HK02', 'Năm học: 2026-2027', 'Khóa: Khóa 26', 'Hệ: Chính quy'
      ]);
      assert.deepEqual(rows[4], [
        'Học phần: ', '', 'Lớp học phần: ', 'Lịch học: , , '
      ]);
      assert.deepEqual(rows[5], [
        'Cấu hình QR: đổi mỗi 5 giây',
        '',
        'Thời gian SV điền Họ tên & MSSV: 45 giây'
      ]);
      assert.equal(rows.length, 8);
    });

    it('clamps attendance score at 0 when penalties exceed 10 and cleans float drift in bonus', () => {
      const sessions = Array.from({ length: 12 }, (_, idx) => ({
        id: `b_${idx + 1}`,
        title: `Buổi ${idx + 1}`,
        date: '01/03/2026'
      }));
      const attendance = {};
      sessions.forEach((s) => {
        attendance[s.id] = { SV001: { status: 'A' } };
      });
      const cls = {
        sessions,
        students: [{ stt: 1, mssv: 'SV001', classSv: 'L1', firstName: 'Họ', lastName: 'Tên', dob: '01/01/2005' }],
        attendance,
        bonus: {
          b_1: { SV001: 0.1 },
          b_2: { SV001: 0.2 }
        }
      };

      const rows = ExcelExport.buildAttendanceExportRows(cls);
      const stRow = rows[8];
      const bonusCol = 6 + sessions.length + 4;
      const scoreCol = 6 + sessions.length + 5;
      assert.equal(stRow[bonusCol], 0.3);
      assert.equal(stRow[scoreCol], 0);
    });
  });

  describe('buildConfigSheetRows & buildExportSheets', () => {
    it('builds the 7-row CauHinh table accurately', () => {
      const cls = createSampleClass();
      const rows = ExcelExport.buildConfigSheetRows(
        cls,
        { qrRotateSec: 8, qrFillSec: 50, allowUnknownCheckin: true },
        '25/03/2026, 10:15:00'
      );

      assert.deepEqual(rows, [
        ['Cấu hình điểm danh', 'Giá trị'],
        ['Chu kỳ đổi mã QR (giây)', 8],
        ['Thời gian SV điền Họ tên & MSSV (giây)', 50],
        ['Cho phép MSSV ngoài danh sách', 'Có'],
        ['Lớp học phần', '262BMA204501'],
        ['Học phần', 'Toán kinh tế nâng cao'],
        ['Xuất lúc', '25/03/2026, 10:15:00']
      ]);
    });

    it('defaults allowUnknownCheckin to Không and populates timestamp when exportedAtStr omitted', () => {
      const rows = ExcelExport.buildConfigSheetRows({ classCode: 'C1', courseName: 'M1' });
      assert.equal(rows[1][1], 5);
      assert.equal(rows[2][1], 45);
      assert.equal(rows[3][1], 'Không');
      assert.equal(typeof rows[6][1], 'string');
      assert.ok(rows[6][1].length > 0);
    });

    it('buildExportSheets returns DiemDanh and CauHinh sheets', () => {
      const cls = createSampleClass();
      const sheets = ExcelExport.buildExportSheets(cls, { qrRotateSec: 5, qrFillSec: 45 }, 'NOW');
      assert.equal(sheets.length, 2);
      assert.equal(sheets[0].name, 'DiemDanh');
      assert.equal(sheets[1].name, 'CauHinh');
      assert.equal(sheets[0].rows.length, 11);
      assert.equal(sheets[1].rows.length, 7);
    });
  });

  describe('buildCsvContent', () => {
    it('prepends UTF-8 BOM, uses CRLF, and RFC-4180 quotes every cell including quotes, commas, and newlines', () => {
      const csv = ExcelExport.buildCsvContent([
        ['Mã SV', 'Ghi chú'],
        ['K2601', 'Nói "Xin chào", đi trễ\ndòng 2'],
        [],
        [1, null, undefined, 0]
      ]);

      assert.ok(csv.startsWith('\uFEFF'));
      const withoutBom = csv.slice(1);
      const expected = [
        '"Mã SV","Ghi chú"',
        '"K2601","Nói ""Xin chào"", đi trễ\ndòng 2"',
        '',
        '"1","","","0"'
      ].join('\r\n');
      assert.equal(withoutBom, expected);
    });
  });

  describe('UMD browser global mode', () => {
    it('exposes window.UELExcelExport when loaded in a browser-like VM without CommonJS module', () => {
      const code = fs.readFileSync(path.join(__dirname, '..', 'excel-export.js'), 'utf8');
      const sandbox = { window: {}, self: null };
      sandbox.self = sandbox.window;
      vm.runInNewContext(code, sandbox);

      assert.equal(typeof sandbox.window.UELExcelExport, 'object');
      assert.equal(typeof sandbox.window.UELExcelExport.buildAttendanceExportRows, 'function');
      assert.equal(typeof sandbox.window.UELExcelExport.buildClassWorkbookBytes, 'function');
    });
  });
});

describe('xlsx-writer.js & XLSX round-trip verification', () => {
  it('throws an error when buildWorkbookBytes is called with empty or invalid sheets', () => {
    assert.throws(() => UELXlsx.buildWorkbookBytes([]), /Không có dữ liệu/);
    assert.throws(() => UELXlsx.buildWorkbookBytes(null), /Không có dữ liệu/);
    assert.throws(() => UELXlsx.buildWorkbookBytes([{}]), /Không có dữ liệu/);
  });

  it('writes valid ZIP local (0x04034b50), central directory (0x02014b50), and EOCD (0x06054b50) headers', () => {
    const bytes = UELXlsx.buildWorkbookBytes([
      { name: 'Sheet1', rows: [['Hello', 123]] }
    ]);
    assert.ok(bytes instanceof Uint8Array);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // Local file header at byte 0
    assert.equal(dv.getUint32(0, true), 0x04034b50);

    // EOCD at last 22 bytes (no ZIP comment)
    const eocdOffset = bytes.length - 22;
    assert.equal(dv.getUint32(eocdOffset, true), 0x06054b50);

    // 4 package files ([Content_Types].xml, _rels/.rels, xl/workbook.xml, xl/_rels/workbook.xml.rels) + 1 sheet = 5 entries
    const entryCount = dv.getUint16(eocdOffset + 10, true);
    assert.equal(entryCount, 5);

    // Central directory starts at cdOffset and has signature 0x02014b50
    const cdOffset = dv.getUint32(eocdOffset + 16, true);
    assert.equal(dv.getUint32(cdOffset, true), 0x02014b50);
  });

  it('escapes XML special characters (& < > " \') in cells and sheet names accurately', async () => {
    const trickyText = `A & B < C > D "quote" 'apostrophe' &amp;`;
    const bytes = UELXlsx.buildWorkbookBytes([
      { name: `Tab&1<"'>`, rows: [[trickyText, '  leading & trailing spaces  ']] }
    ]);

    const decoded = await UELImport.sheetsFromXlsxBuffer(bytes);
    assert.equal(decoded.length, 1);
    assert.equal(decoded[0].name, `Tab&1<"'>`);
    assert.equal(decoded[0].rows[0][0], trickyText);
    assert.equal(decoded[0].rows[0][1], '  leading & trailing spaces  ');
  });

  it('supports wide sheets (>26 columns: Z, AA, AB, ..., AZ, BA) accurately', async () => {
    const wideHeader = Array.from({ length: 55 }, (_, i) => `Col_${i + 1}`);
    const wideValues = Array.from({ length: 55 }, (_, i) => (i + 1) * 10);
    const bytes = UELXlsx.buildWorkbookBytes([
      { name: 'WideSheet', rows: [wideHeader, wideValues] }
    ]);

    const decoded = await UELImport.sheetsFromXlsxBuffer(bytes);
    assert.deepEqual(decoded[0].rows[0], wideHeader);
    assert.deepEqual(decoded[0].rows[1], wideValues.map(String));
  });

  it('sanitizes sheet names (>31 chars, invalid characters \\/?*[]:, empty, and duplicates)', async () => {
    const longName = 'Bang_Diem_Danh_Lop_Hoc_Phan_2026_HK02_Extra';
    const bytes = UELXlsx.buildWorkbookBytes([
      { name: 'A\\B/C?D*E[F]G:H', rows: [['r1']] },
      { name: longName, rows: [['r2']] },
      { name: longName, rows: [['r3']] },
      { name: 'Dup', rows: [['r4']] },
      { name: 'Dup', rows: [['r5']] },
      { name: '', rows: [['r6']] }
    ]);

    const decoded = await UELImport.sheetsFromXlsxBuffer(bytes);
    assert.equal(decoded.length, 6);
    assert.equal(decoded[0].name, 'A B C D E F G H');
    assert.equal(decoded[1].name.length, 31);
    assert.equal(decoded[1].name, longName.slice(0, 31));
    assert.ok(decoded[2].name.length <= 31);
    assert.notEqual(decoded[2].name, decoded[1].name);
    assert.ok(decoded[2].name.endsWith(' 2'));
    assert.equal(decoded[3].name, 'Dup');
    assert.equal(decoded[4].name, 'Dup 2');
    assert.equal(decoded[5].name, 'Sheet');
  });

  it('performs full round-trip verification of buildClassWorkbookBytes via sheetsFromXlsxBuffer', async () => {
    const cls = createSampleClass();
    const settings = { qrRotateSec: 7, qrFillSec: 55, allowUnknownCheckin: true };
    const exportedAt = '28/03/2026, 08:30:00';

    const expectedSheets = ExcelExport.buildExportSheets(cls, settings, exportedAt);
    const bytes = ExcelExport.buildClassWorkbookBytes(cls, settings, UELXlsx, exportedAt);
    assert.ok(bytes instanceof Uint8Array && bytes.byteLength > 200);

    const decodedSheets = await UELImport.sheetsFromXlsxBuffer(bytes);
    assert.equal(decodedSheets.length, 2);
    assert.equal(decodedSheets[0].name, 'DiemDanh');
    assert.equal(decodedSheets[1].name, 'CauHinh');

    // Compare every row & cell of DiemDanh and CauHinh
    for (let s = 0; s < expectedSheets.length; s++) {
      const expectedRows = expectedSheets[s].rows;
      const actualRows = decodedSheets[s].rows;
      assert.equal(actualRows.length, expectedRows.length, `Row count mismatch in sheet ${expectedSheets[s].name}`);

      for (let r = 0; r < expectedRows.length; r++) {
        assert.deepEqual(
          normalizeRowForComparison(actualRows[r]),
          normalizeRowForComparison(expectedRows[r]),
          `Mismatch at sheet ${expectedSheets[s].name} row ${r}`
        );
      }
    }

    // Also verify default auto-resolution of UELXlsx when xlsxWriter argument is omitted
    const bytesAuto = ExcelExport.buildClassWorkbookBytes(cls, settings, null, exportedAt);
    const decodedAuto = await UELImport.sheetsFromXlsxBuffer(bytesAuto);
    assert.equal(decodedAuto.length, 2);
    assert.equal(decodedAuto[0].name, 'DiemDanh');
    assert.equal(decodedAuto[1].name, 'CauHinh');

    // Verify re-importing the exported workbook with parseClassSheets recovers all 3 students & metadata
    const reimported = UELImport.parseClassSheets(decodedSheets, 'Exported.xlsx');
    assert.equal(reimported.ok, true);
    assert.equal(reimported.sheetName, 'DiemDanh');
    assert.equal(reimported.cls.students.length, 3);
    assert.equal(reimported.cls.classCode, '262BMA204501');
    assert.equal(reimported.cls.courseName, 'Toán kinh tế nâng cao');
  });
});
