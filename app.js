/**
 * UEL SmartAttend - Quản lý lớp theo môn, buổi trong tuần, nhập/xuất Excel
 * và điểm danh QR động (chu kỳ đổi mã & thời gian điền Họ tên + MSSV cài được).
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'uel_smart_attend_v1';
  // Các module nghiệp vụ dùng chung (qr-token, import-parser, attendance-core, stats-engine, excel-export)
  const Token = window.UELToken;
  const ImportParser = window.UELImport;
  const Attendance = window.UELAttendance;
  const Stats = window.UELStats;
  const ExcelExport = window.UELExcelExport;
  const EXPECTED_SERVER_VERSION = 9;
  if (!Token || !ImportParser || !Attendance || !Stats || !ExcelExport) {
    console.error('Thiếu module lõi (qr-token.js, import-parser.js, attendance-core.js, stats-engine.js hoặc excel-export.js) — hãy kiểm tra lại thư mục ứng dụng.');
  }

  // Dữ liệu gốc từ file Excel của Trường Đại học Kinh tế - Luật được người dùng cung cấp
  const DEFAULT_UEL_CSV = `TRƯỜNG ĐẠI HỌC KINH TẾ - LUẬT,,,,,,,,,,,,,,,,CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM,,,,,,,,,,,,,
PHÒNG ĐÀO TẠO,,,,,,,,,,,,,,,,Độc lập - Tự do - Hạnh phúc,,,,,,,,,,,,,
DANH SÁCH SINH VIÊN,,,,,,,,,,,,,,,,,,,,,,,,,,,,,
Học kỳ:,,,,HK02,,,Năm học:,,2026-2027,,,,,Khóa học:,,,,,,Khóa 26,,,,,Hệ:,Chính quy,,,
Ngành/Chuyên ngành: ,,,,,,,,,,,,,,,,,,,,,,,,,,,,,
Học phần:,,,,,262BMA2045 - Nhập môn phân tích dữ liệu,,,,,,,,,,,,,Lớp học phần: ,,,,,262BMA204505,,,,,,
Thời gian học: Bắt đầu: 16/12/2026 - Kết thúc: 03/03/2027,,,,,,,,,,,,,,,,,,,,,,,,,,,,,
,"Thứ 4, Tiết 10->12, 16/12/2026->03/03/2027, Phòng A.610",,,,,,,,,,,,,,,,,,,,,HSĐQT: 30%,,,,,HSĐKT: 70%,,
,,,,,,,,,,,,,,,,,,,,,,,,,,,,,
STT,,,Mã SV,,,Lớp SV,,Họ lót,,,Tên,,,,,,Ngày sinh,,,,"Điểm thi kết thúc HP",,,"Điểm quá trình",,,,Điểm HP,Ghi chú
1,,,K269990001,,,K26409B,,Phan Hoài Khánh ,,,Mai,,,,,,21/02/2008,,,,,,,,,,,,
2,,,K269990002,,,K26409B,,Huỳnh Mỹ ,,,An,,,,,,11/06/2008,,,,,,,,,,,,
3,,,K269990003,,,K26409B,,Võ Phương Bảo ,,,Thuận,,,,,,10/12/2008,,,,,,,,,,,,
4,,,K269990004,,,K26409B,,Vũ Khánh ,,,Trí,,,,,,21/10/2008,,,,,,,,,,,,
5,,,K269990005,,,K26409B,,Võ Đức Phương ,,,Sang,,,,,,27/12/2008,,,,,,,,,,,,
6,,,K269990006,,,K26409B,,Ngô Tuấn ,,,Nghĩa,,,,,,04/08/2008,,,,,,,,,,,,
7,,,K269990007,,,K26409B,,Ngô Thị ,,,Linh,,,,,,10/05/2008,,,,,,,,,,,,
8,,,K269990008,,,K26409B,,Hồ Hoài ,,,Định,,,,,,09/08/2008,,,,,,,,,,,,
9,,,K269990009,,,K26409B,,Hồ Đức Quang ,,,Tâm,,,,,,09/06/2008,,,,,,,,,,,,
10,,,K269990010,,,K26409B,,Hồ Ngọc Thu ,,,Thịnh,,,,,,12/05/2008,,,,,,,,,,,,
11,,,K269990011,,,K26409B,,Ngô Kim ,,,Nam,,,,,,06/04/2008,,,,,,,,,,,,
12,,,K269990012,,,K26409B,,Phan Hoài ,,,Hạnh,,,,,,22/12/2008,,,,,,,,,,,,
13,,,K269990013,,,K26409B,,Vũ Kim ,,,Tú,,,,,,17/04/2008,,,,,,,,,,,,
14,,,K269990014,,,K26409B,,Lý Gia ,,,Vy,,,,,,25/04/2008,,,,,,,,,,,,
15,,,K269990015,,,K26409B,,Huỳnh Tuấn Thu ,,,Đạo,,,,,,09/09/2008,,,,,,,,,,,,
16,,,K269990016,,,K26409B,,Võ Hữu ,,,Long,,,,,,18/01/2008,,,,,,,,,,,,
17,,,K269990017,,,K26409B,,Lý Anh ,,,Quân,,,,,,04/10/2008,,,,,,,,,,,,
18,,,K269990018,,,K26409B,,Phạm Tuấn ,,,Khải,,,,,,18/12/2008,,,,,,,,,,,,
19,,,K269990019,,,K26409B,,Lê Khánh ,,,Quỳnh,,,,,,21/12/2008,,,,,,,,,,,,
20,,,K269990020,,,K26409B,,Đỗ Thanh Minh ,,,Toàn,,,,,,19/11/2008,,,,,,,,,,,,
21,,,K269990021,,,K26409B,,Dương Thu Tuấn ,,,Thắng,,,,,,13/01/2008,,,,,,,,,,,,
22,,,K269990022,,,K26409B,,Huỳnh Phương Hoài ,,,Việt,,,,,,25/09/2008,,,,,,,,,,,,
23,,,K269990023,,,K26409B,,Vũ Bảo ,,,Lâm,,,,,,05/06/2008,,,,,,,,,,,,
24,,,K269990024,,,K26409B,,Ngô Quang ,,,Trang,,,,,,20/01/2008,,,,,,,,,,,,
25,,,K269990025,,,K26409B,,Đỗ Minh ,,,Mẫn,,,,,,28/03/2008,,,,,,,,,,,,
26,,,K269990026,,,K26409B,,Lê Đức ,,,Tùng,,,,,,06/05/2008,,,,,,,,,,,,
27,,,K269990027,,,K26409B,,Ngô Thị Hoài ,,,Phúc,,,,,,22/08/2008,,,,,,,,,,,,
28,,,K269990028,,,K26409B,,Võ Gia ,,,Phát,,,,,,04/12/2008,,,,,,,,,,,,
29,,,K269990029,,,K26409B,,Ngô Tuấn Thu ,,,Phong,,,,,,16/11/2008,,,,,,,,,,,,
30,,,K269990030,,,K26409B,,Phan Thị ,,,Thảo,,,,,,03/05/2008,,,,,,,,,,,,
31,,,K269990031,,,K26409B,,Phan Quang Thanh ,,,Lan,,,,,,26/07/2008,,,,,,,,,,,,
32,,,K269990032,,,K26409B,,Dương Minh Đức ,,,Ngân,,,,,,15/09/2008,,,,,,,,,,,,
33,,,K269990033,,,K26409B,,Dương Khánh ,,,Ánh,,,,,,20/04/2008,,,,,,,,,,,,
34,,,K269990034,,,K26409B,,Phạm Minh Gia ,,,Hương,,,,,,14/02/2008,,,,,,,,,,,,
35,,,K269990035,,,K26409B,,Phan Ngọc Đức ,,,Khoa,,,,,,24/10/2008,,,,,,,,,,,,
36,,,K269990036,,,K26409B,,Lê Khánh Đức ,,,Gấm,,,,,,24/06/2008,,,,,,,,,,,,
37,,,K269990037,,,K26409B,,Võ Gia Thị ,,,Quý,,,,,,23/02/2008,,,,,,,,,,,,
38,,,K269990038,,,K26409B,,Vũ Khánh Minh ,,,Kiên,,,,,,28/09/2008,,,,,,,,,,,,
39,,,K269990039,,,K26409B,,Nguyễn Tuấn Đức ,,,Nhung,,,,,,08/11/2008,,,,,,,,,,,,
40,,,K269990040,,,K26409B,,Hoàng Bảo Khánh ,,,Hà,,,,,,01/11/2008,,,,,,,,,,,,
41,,,K269990041,,,K26409B,,Huỳnh Minh ,,,Hòa,,,,,,27/11/2008,,,,,,,,,,,,
42,,,K269990042,,,K26409B,,Nguyễn Đức ,,,Vinh,,,,,,28/10/2008,,,,,,,,,,,,
43,,,K269990043,,,K26409B,,Phan Quang ,,,Đạt,,,,,,01/04/2008,,,,,,,,,,,,
44,,,K269990044,,,K26409B,,Đặng Bảo ,,,Sơn,,,,,,12/08/2008,,,,,,,,,,,,
45,,,K269990045,,,K26409B,,Đặng Ngọc ,,,Trung,,,,,,05/08/2008,,,,,,,,,,,,
46,,,K269990046,,,K26409B,,Đỗ Minh Ngọc ,,,Châu,,,,,,03/10/2008,,,,,,,,,,,,
47,,,K269990047,,,K26409B,,Lý Thanh Bảo ,,,Vân,,,,,,24/04/2008,,,,,,,,,,,,
48,,,K269990048,,,K26409B,,Dương Phương ,,,Tiến,,,,,,16/03/2008,,,,,,,,,,,,
49,,,K269990049,,,K26409B,,Phan Hoài Ngọc ,,,Xuân,,,,,,16/07/2008,,,,,,,,,,,,
50,,,K269990050,,,K26409B,,Huỳnh Kim Phương ,,,Đăng,,,,,,01/06/2008,,,,,,,,,,,,
51,,,K269990051,,,K26409B,,Dương Tuấn Minh ,,,Bích,,,,,,19/01/2008,,,,,,,,,,,,
52,,,K269990052,,,K26409B,,Phạm Hoài ,,,Hải,,,,,,08/09/2008,,,,,,,,,,,,
53,,,K269990053,,,K26409B,,Trần Văn ,,,Bình,,,,,,20/07/2008,,,,,,,,,,,,
54,,,K269990054,,,K26409B,,Dương Minh Văn ,,,Hậu,,,,,,15/12/2008,,,,,,,,,,,,
55,,,K269990055,,,K26409B,,Ngô Thu ,,,Lộc,,,,,,10/02/2008,,,,,,,,,,,,
56,,,K269990056,,,K26409B,,Phạm Quang Phương ,,,Dũng,,,,,,21/03/2008,,,,,,,,,,,,
57,,,K269990057,,,K26409B,,Võ Tuấn Bảo ,,,Uyên,,,,,,01/12/2008,,,,,,,,,,,,
58,,,K269990058,,,K26409B,,Vũ Minh ,,,Cường,,,,,,02/11/2008,,,,,,,,,,,,
59,,,K269990059,,,K26409B,,Phan Minh Khánh ,,,Nga,,,,,,24/07/2008,,,,,,,,,,,,
60,,,K269990060,,,K26409B,,Dương Mỹ ,,,Giang,,,,,,12/12/2008,,,,,,,,,,,,
61,,,K269990061,,,K26409B,,Dương Ngọc ,,,Hoa,,,,,,12/05/2008,,,,,,,,,,,,
62,,,K269990062,,,K26409B,,Trần Hữu Thu ,,,Lực,,,,,,12/03/2008,,,,,,,,,,,,
63,,,K269990063,,,K26409B,,Nguyễn Khánh ,,,Nguyên,,,,,,25/03/2008,,,,,,,,,,,,
64,,,K269990064,,,K26409B,,Huỳnh Khánh Văn ,,,Nhi,,,,,,21/05/2008,,,,,,,,,,,,`;

  // State toàn cục
  let state = {
    classes: [],
    selectedClassId: null,
    selectedSessionId: null,
    dayFilter: 'ALL',
    viewMode: 'session', // 'session' | 'matrix'
    searchQuery: '',
    statusFilter: 'ALL',
    lanServerOrigin: null,
    lastHighlightedMssv: null,
    qrRotateSec: 5,     // Chu kỳ tự động đổi mã QR (giây) - có thể cài trong modal QR
    qrFillSec: 45,      // Thời gian SV được điền Họ tên & MSSV sau khi quét (giây)
    qrBaseUrl: '',      // Địa chỉ máy chủ ghi vào mã QR (LAN hoặc địa chỉ công khai)
    allowUnknownCheckin: false, // Cho phép MSSV ngoài danh sách Excel tự thêm vào lớp?
    isStudentMode: false,
    qrPaused: false
  };

  // Kênh đồng bộ thời gian thực giữa các Tab
  const broadcastChannel = typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel('uel_smart_attend_channel')
    : null;

  // ================== TIỆN ÍCH CHUỖI & NGÀY THÁNG (ỦY QUYỀN CHO UELAttendance) ==================
  function normalizeVi(str) {
    return Attendance.normalizeVi(str);
  }

  /** Chống vỡ giao diện khi tên/mã trong file Excel có ký tự &, <, >, "... */
  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /** Điểm cộng: cho phép 0 – 10, nhập kiểu 1,5 cũng hiểu. */
  function parseBonus(value) {
    return Attendance.parseBonus(value);
  }

  function formatBonus(value) {
    return Attendance.formatBonus(value);
  }

  function parseDdMmYyyy(str) {
    return Attendance.parseDdMmYyyy(str);
  }

  function formatDdMmYyyy(date) {
    return Attendance.formatDdMmYyyy(date);
  }

  function generateWeeklySessions(startStr, endStr, dayOfWeekLabel, scheduleDetail) {
    return Attendance.generateWeeklySessions(startStr, endStr, dayOfWeekLabel, scheduleDetail);
  }

  // ================== NHẬP DANH SÁCH LỚP TỪ EXCEL / CSV ==================
  // Toàn bộ phần đọc file nằm trong import-parser.js: hoạt động offline,
  // đọc trực tiếp .xlsx (không cần thư viện ngoài) và .csv nhiều kiểu phân cách.
  function buildDefaultClassFromSample() {
    const title = '262BMA2045 - Nhập môn phân tích dữ liệu';
    const sheets = ImportParser.sheetsFromText(DEFAULT_UEL_CSV, title);
    const result = ImportParser.parseClassSheets(sheets, title);
    if (!result.ok || !result.cls) {
      throw new Error('Không đọc được dữ liệu lớp mẫu.');
    }
    return result.cls;
  }

  function buildClassFromSheets(sheets, fileName) {
    return ImportParser.parseClassSheets(sheets, fileName);
  }

  // ================== MÃ QR ĐỘNG (DÙNG CHUNG VỚI TRANG SINH VIÊN) ==================
  function computeSlotToken(classId, sessionId, slotIndex) {
    return Token.computeToken(classId, sessionId, slotIndex);
  }

  function getQrIntervalMs(customSec) {
    return Token.intervalMs(customSec || state.qrRotateSec);
  }

  function getCurrentSlotIndex(customSec) {
    return Token.slotIndex(customSec || state.qrRotateSec);
  }

  // ================== ÂM BÁO KHI SINH VIÊN QUÉT QR THÀNH CÔNG ==================
  function playCheckinSound() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.09); // A5
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.28);
    } catch (_) {}
  }

  function showToast(message, color = '#10b981') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const item = document.createElement('div');
    item.className = 'toast-item';
    item.style.borderLeftColor = color;
    item.innerHTML = `<span>${esc(message)}</span>`;
    container.appendChild(item);
    setTimeout(() => {
      item.style.opacity = '0';
      item.style.transition = 'opacity 0.25s';
      setTimeout(() => item.remove(), 250);
    }, 3400);
  }

  // ================== LƯU & ĐỒNG BỘ DỮ LIỆU ==================
  function saveState() {
    // Trang sinh viên chạy qua server chỉ giữ bản danh sách rút gọn (không có kết quả điểm danh).
    // Nếu mở form SV trên chính máy giảng viên mà ghi bản này vào localStorage, tab giảng viên sẽ nạp
    // lại nó rồi đẩy lên server → mất hết kết quả điểm danh trước đó. Vì vậy không ghi gì cả.
    if (state.isStudentMode && !isFileMode()) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        classes: state.classes,
        selectedClassId: state.selectedClassId,
        selectedSessionId: state.selectedSessionId,
        qrRotateSec: state.qrRotateSec,
        qrFillSec: state.qrFillSec,
        qrBaseUrl: state.qrBaseUrl,
        allowUnknownCheckin: state.allowUnknownCheckin
      }));
    } catch (e) {
      console.error('Save state error:', e);
    }
    // Trang sinh viên không được ghi đè dữ liệu của giảng viên lên server.
    if (!state.isStudentMode) {
      scheduleStateSync();
      scheduleBackup();
    }
  }

  function normalizeClassRecord(cls) {
    return Attendance.normalizeClassRecord(cls);
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.classes) && parsed.classes.length > 0) {
          const cfg = Token.normalizeSettings(parsed.qrRotateSec, parsed.qrFillSec);
          state.qrRotateSec = cfg.qrRotateSec;
          state.qrFillSec = cfg.qrFillSec;
          state.qrBaseUrl = typeof parsed.qrBaseUrl === 'string' ? parsed.qrBaseUrl : '';
          state.allowUnknownCheckin = Boolean(parsed.allowUnknownCheckin);
          state.classes = parsed.classes.map(normalizeClassRecord).filter(Boolean);
          if (state.classes.length === 0) throw new Error('Dữ liệu lớp không hợp lệ');
          state.selectedClassId = parsed.selectedClassId || state.classes[0].id;
          const cls = getCurrentClass();
          state.selectedSessionId = parsed.selectedSessionId || (cls && cls.sessions[0] ? cls.sessions[0].id : null);
          return;
        }
      }
    } catch (e) {
      console.warn('Load state fallback:', e);
    }
    // Khởi tạo từ file Excel mẫu của người dùng
    resetToDefaultClass();
  }

  function resetToDefaultClass() {
    const defaultClass = buildDefaultClassFromSample();
    state.classes = [defaultClass];
    state.selectedClassId = defaultClass.id;
    state.selectedSessionId = defaultClass.sessions[0].id;
    saveState();
  }

  function getCurrentClass() {
    return state.classes.find(c => c.id === state.selectedClassId) || state.classes[0] || null;
  }

  function getCurrentSession(cls) {
    const c = cls || getCurrentClass();
    if (!c) return null;
    return c.sessions.find(s => s.id === state.selectedSessionId) || c.sessions[0] || null;
  }

  // ================== XỬ LÝ GHI NHẬN ĐIỂM DANH SINH VIÊN ==================
  function namesMatch(student, inputName) {
    return Attendance.namesMatch(student, inputName);
  }

  function recordStudentCheckin(payload) {
    const res = Attendance.recordStudentCheckin(state.classes, payload);
    if (!res.ok || res.dryRun) {
      return res;
    }

    state.lastHighlightedMssv = res.student.mssv;
    saveState();

    // Phát thông báo sang các tab khác trên cùng trình duyệt (chỉ khi không có server:
    // có server thì máy giảng viên nhận điểm danh qua /api/checkins-poll).
    if (broadcastChannel && !(state.isStudentMode && !isFileMode())) {
      broadcastChannel.postMessage({
        type: 'CHECKIN_SUCCESS',
        classId: res.cls.id,
        sessionId: res.session.id,
        student: res.student,
        record: res.record,
        bonus: res.bonus
      });
    }

    return res;
  }

  // ================== RENDER GIAO DIỆN GIẢNG VIÊN ==================
  function renderAllTeacherUI() {
    renderSidebarClassList();
    renderCourseBanner();
    renderSessionsStrip();
    renderStatsAndTable();
    renderQrLiveFeed();
  }

  function renderSidebarClassList() {
    const container = document.getElementById('classListContainer');
    if (!container) return;

    const filtered = state.classes.filter(c => {
      if (state.dayFilter === 'ALL') return true;
      return (c.dayOfWeek || '').toLowerCase() === state.dayFilter.toLowerCase();
    });

    if (filtered.length === 0) {
      container.innerHTML = `<div style="padding:18px 12px; text-align:center; color:#94a3b8; font-size:12.5px;">
        Không có lớp học phần nào vào <strong>${state.dayFilter}</strong>.
      </div>`;
      return;
    }

    container.innerHTML = filtered.map(c => {
      const isActive = c.id === state.selectedClassId;
      return `
        <div class="class-card-item ${isActive ? 'active' : ''}" data-class-id="${esc(c.id)}">
          <button type="button" class="class-card-delete" data-delete-class-id="${esc(c.id)}"
            title="Xóa lớp học phần này" aria-label="Xóa lớp ${esc(c.classCode)}">🗑</button>
          <div class="course-code">
            <span>${esc(c.classCode)}</span>
            <span>${esc(c.dayOfWeek)}</span>
          </div>
          <div class="course-name">${esc(c.courseName)}</div>
          <div class="course-meta">
            <span>👥 ${c.students.length} SV</span>
            <span>•</span>
            <span>${esc(c.periods)}</span>
            <span>•</span>
            <span>${esc(c.room)}</span>
          </div>
        </div>
      `;
    }).join('');

    container.querySelectorAll('.class-card-delete').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation(); // không chọn lớp khi bấm nút xóa
        deleteClass(btn.getAttribute('data-delete-class-id'));
      });
    });

    container.querySelectorAll('.class-card-item').forEach(el => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-class-id');
        state.selectedClassId = id;
        const cls = getCurrentClass();
        if (cls && cls.sessions.length > 0) {
          state.selectedSessionId = cls.sessions[0].id;
        }
        saveState();
        renderAllTeacherUI();
      });
    });
  }

  // ================== XÓA LỚP HỌC PHẦN (CÓ HOÀN TÁC) ==================
  function countClassCheckins(cls) {
    const att = (cls && cls.attendance) || {};
    return Object.keys(att).reduce(function (sum, sessionId) {
      return sum + Object.keys(att[sessionId] || {}).length;
    }, 0);
  }

  function deleteClass(classId) {
    const index = state.classes.findIndex(c => c.id === classId);
    if (index < 0) return;
    const cls = state.classes[index];
    const checkins = countClassCheckins(cls);
    const isLast = state.classes.length === 1;

    const lines = [
      'Xóa lớp học phần ' + cls.classCode + ' - ' + cls.courseName + '?',
      '',
      '• ' + cls.students.length + ' sinh viên, ' + cls.sessions.length + ' buổi học',
      checkins > 0
        ? '• ' + checkins + ' lượt điểm danh đã ghi sẽ bị xóa theo. Nên bấm "Xuất Excel Điểm Danh" trước để lưu lại.'
        : '• Lớp chưa có lượt điểm danh nào.'
    ];
    if (isLast) lines.push('• Đây là lớp cuối cùng: sau khi xóa, phần mềm hiện lại lớp mẫu.');
    lines.push('', 'Sau khi xóa có vài giây để bấm "Hoàn tác".');
    if (!confirm(lines.join('\n'))) return;

    const snapshot = {
      cls: cls,
      index: index,
      selectedClassId: state.selectedClassId,
      selectedSessionId: state.selectedSessionId,
      wasLast: isLast
    };

    state.classes.splice(index, 1);
    if (state.classes.length === 0) {
      resetToDefaultClass();
    } else if (state.selectedClassId === classId) {
      const next = state.classes[Math.min(index, state.classes.length - 1)];
      state.selectedClassId = next.id;
      state.selectedSessionId = next.sessions[0] ? next.sessions[0].id : null;
    }
    saveState();
    renderAllTeacherUI();
    showUndoToast('🗑 Đã xóa lớp ' + cls.classCode + '.', function () { undoDeleteClass(snapshot); });
  }

  function undoDeleteClass(snapshot) {
    if (snapshot.wasLast) {
      // Bỏ lớp mẫu vừa tự thêm khi xóa lớp cuối cùng (có thể trùng mã với lớp vừa xóa).
      state.classes = [];
    }
    if (state.classes.some(c => c.id === snapshot.cls.id)) return;
    state.classes.splice(Math.min(snapshot.index, state.classes.length), 0, snapshot.cls);
    state.selectedClassId = snapshot.selectedClassId;
    state.selectedSessionId = snapshot.selectedSessionId;
    if (!getCurrentClass() || getCurrentClass().id !== state.selectedClassId) {
      state.selectedClassId = snapshot.cls.id;
      state.selectedSessionId = snapshot.cls.sessions[0] ? snapshot.cls.sessions[0].id : null;
    }
    saveState();
    renderAllTeacherUI();
    showToast('↩ Đã khôi phục lớp ' + snapshot.cls.classCode + '.');
  }

  function showUndoToast(message, onUndo) {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const item = document.createElement('div');
    item.className = 'toast-item';
    item.style.borderLeftColor = '#ef4444';
    item.innerHTML = '<span>' + esc(message) + '</span>' +
      '<button type="button" class="toast-undo-btn">↩ Hoàn tác</button>';
    container.appendChild(item);
    let done = false;
    const close = function () {
      if (!item.isConnected) return;
      item.style.opacity = '0';
      item.style.transition = 'opacity 0.25s';
      setTimeout(() => item.remove(), 250);
    };
    item.querySelector('.toast-undo-btn').addEventListener('click', function () {
      if (done) return;
      done = true;
      close();
      onUndo();
    });
    setTimeout(function () { done = true; close(); }, 10000);
  }

  function renderCourseBanner() {
    const cls = getCurrentClass();
    if (!cls) return;
    document.getElementById('bannerUniversity').textContent =
      `${cls.university || 'TRƯỜNG ĐẠI HỌC KINH TẾ - LUẬT'} • ${cls.semester || 'HK02'} (${cls.academicYear || '2026-2027'})`;
    document.getElementById('bannerCourseTitle').textContent = cls.courseName;

    const launchBtn = document.getElementById('btnLaunchQR');
    if (launchBtn) {
      launchBtn.innerHTML = `<span>📲</span> Tạo Mã QR Điểm Danh (Đổi ${state.qrRotateSec}s)`;
    }

    const badgesEl = document.getElementById('bannerBadges');
    badgesEl.innerHTML = `
      <span class="meta-badge">Mã LHP: <strong>${esc(cls.classCode)}</strong></span>
      <span class="meta-badge">Lịch học: <strong>${esc(cls.dayOfWeek)}${cls.periods ? ', ' + esc(cls.periods) : ''}</strong></span>
      ${cls.room ? `<span class="meta-badge">Phòng: <strong>${esc(cls.room)}</strong></span>` : ''}
      <span class="meta-badge">Thời gian: <strong>${esc(cls.startDate || '—')}${cls.endDate ? ' → ' + esc(cls.endDate) : ''}</strong></span>
      <span class="meta-badge">Sĩ số: <strong>${cls.students.length} sinh viên</strong></span>
      <button type="button" class="meta-badge meta-badge-settings" id="btnQrSettings" title="Mở cài đặt thời gian đổi mã QR và thời gian sinh viên điền Họ tên & MSSV">
        ⚙️ Cài đặt thời gian: QR <strong>${state.qrRotateSec}s</strong> • Điền <strong>${state.qrFillSec}s</strong>
      </button>
    `;
    syncQrSettingsUI();
  }

  function renderSessionsStrip() {
    const cls = getCurrentClass();
    const strip = document.getElementById('sessionsStrip');
    if (!cls || !strip) return;

    strip.innerHTML = cls.sessions.map(s => {
      const isActive = s.id === state.selectedSessionId && state.viewMode === 'session';
      const sessionStats = Stats.computeSessionStats(cls, s.id);

      return `
        <button type="button" class="session-chip ${isActive ? 'active' : ''}" data-session-id="${esc(s.id)}">
          <div class="session-chip-top">
            <span>${esc(s.title)}</span>
            <span>${esc(s.dayOfWeek)}</span>
          </div>
          <div class="session-chip-date">📅 ${esc(s.date)}</div>
          <div class="session-chip-stat ${sessionStats.hasData ? 'has-data' : ''}">
            ${sessionStats.hasData ? `✓ Có mặt: ${sessionStats.presentChipCount}/${sessionStats.total}` : 'Chưa điểm danh'}
          </div>
        </button>
      `;
    }).join('');

    strip.querySelectorAll('.session-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        state.selectedSessionId = btn.getAttribute('data-session-id');
        state.viewMode = 'session';
        updateViewTabsUI();
        saveState();
        renderAllTeacherUI();
      });
    });
  }

  function updateViewTabsUI() {
    document.getElementById('tabViewSession').classList.toggle('active', state.viewMode === 'session');
    document.getElementById('tabViewMatrix').classList.toggle('active', state.viewMode === 'matrix');
    document.getElementById('sessionBulkActions').style.display = state.viewMode === 'session' ? 'flex' : 'none';
  }

  function renderStatsAndTable() {
    const cls = getCurrentClass();
    const session = getCurrentSession(cls);
    if (!cls || !session) return;

    const sessionStats = Stats.computeSessionStats(cls, session.id);

    document.getElementById('statTotalCount').textContent = sessionStats.total;
    document.getElementById('statPresentCount').textContent = sessionStats.countP;
    document.getElementById('statLateCount').textContent = sessionStats.countL;
    document.getElementById('statExcusedCount').textContent = sessionStats.countE;
    document.getElementById('statAbsentCount').textContent = sessionStats.countA;

    const thead = document.getElementById('attendanceTableHead');
    const tbody = document.getElementById('attendanceTableBody');

    const filteredStudents = Stats.filterStudents(cls, {
      sessionId: session.id,
      searchQuery: state.searchQuery,
      statusFilter: state.statusFilter,
      viewMode: state.viewMode
    });

    if (state.viewMode === 'session') {
      const attMap = cls.attendance[session.id] || {};
      const bonusMap = (cls.bonus && cls.bonus[session.id]) || {};
      thead.innerHTML = `
        <tr>
          <th style="width:52px;">STT</th>
          <th>Mã SV (MSSV)</th>
          <th>Lớp SV</th>
          <th>Họ lót</th>
          <th>Tên</th>
          <th>Ngày sinh</th>
          <th>Trạng thái (${esc(session.title)} - ${esc(session.date)})</th>
          <th style="width:92px;">Điểm cộng</th>
          <th>Giờ quét / Phương thức</th>
          <th>Ghi chú</th>
        </tr>
      `;

      tbody.innerHTML = filteredStudents.map(st => {
        const rec = attMap[st.mssv] || null;
        const status = rec ? rec.status : '';
        const isHighlighted = state.lastHighlightedMssv === st.mssv;
        const bonusVal = bonusMap[st.mssv];

        return `
          <tr class="${isHighlighted ? 'highlight-checkin' : ''}" data-mssv="${esc(st.mssv)}">
            <td style="font-weight:600; color:#64748b;">${esc(st.stt)}</td>
            <td><span class="mssv-code">${esc(st.mssv)}</span></td>
            <td>${esc(st.classSv || '')}</td>
            <td>${esc(st.firstName)}</td>
            <td style="font-weight:700;">${esc(st.lastName)}</td>
            <td style="color:#64748b;">${esc(st.dob || '')}</td>
            <td>
              <div class="status-btn-group" data-mssv="${esc(st.mssv)}">
                <button type="button" class="status-btn ${status === 'P' ? 'active-P' : ''}" data-status="P" title="Có mặt đúng giờ">Có mặt</button>
                <button type="button" class="status-btn ${status === 'L' ? 'active-L' : ''}" data-status="L" title="Đi trễ">Đi trễ</button>
                <button type="button" class="status-btn ${status === 'E' ? 'active-E' : ''}" data-status="E" title="Vắng có phép">Vắng có phép</button>
                <button type="button" class="status-btn ${status === 'A' ? 'active-A' : ''}" data-status="A" title="Vắng không phép">Vắng KP</button>
              </div>
            </td>
            <td>
              <input type="number" class="bonus-input" data-bonus-mssv="${esc(st.mssv)}" min="0" max="10" step="0.25" value="${bonusVal !== undefined ? esc(formatBonus(bonusVal)) : ''}" placeholder="—" title="Điểm cộng của sinh viên trong buổi này (0–10)" />
            </td>
            <td class="checkin-meta">
              ${rec
                ? (rec.method === 'QR'
                    ? `<span class="checkin-badge-qr">📲 QR ${esc(rec.time)} ${rec.token ? `(#${esc(rec.token)})` : ''}</span>`
                    : rec.method === 'RESTORED'
                      ? '<span>♻️ Khôi phục từ Excel</span>'
                      : `<span>✍️ Thủ công (${esc(rec.time)})</span>`)
                : '<span style="color:#94a3b8;">—</span>'}
            </td>
            <td>
              <input type="text" class="note-input" data-note-mssv="${esc(st.mssv)}" placeholder="Ghi chú (lý do vắng/trễ)..." value="${rec && rec.note ? esc(rec.note) : ''}" />
            </td>
          </tr>
        `;
      }).join('');

      // Gắn sự kiện đổi trạng thái điểm danh
      tbody.querySelectorAll('.status-btn-group .status-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const group = btn.closest('.status-btn-group');
          const mssv = group.getAttribute('data-mssv');
          const newStatus = btn.getAttribute('data-status');
          Attendance.toggleManualAttendance(cls, session.id, mssv, newStatus);
          state.lastHighlightedMssv = null;
          saveState();
          renderSessionsStrip();
          renderStatsAndTable();
        });
      });

      // Gắn sự kiện lưu ghi chú
      tbody.querySelectorAll('.note-input').forEach(inp => {
        inp.addEventListener('change', () => {
          const mssv = inp.getAttribute('data-note-mssv');
          Attendance.setAttendanceNote(cls, session.id, mssv, inp.value);
          saveState();
        });
      });

      // Gắn sự kiện lưu điểm cộng (giảng viên có thể sửa lại số SV đã nhập)
      tbody.querySelectorAll('.bonus-input').forEach(inp => {
        inp.addEventListener('change', () => {
          const mssv = inp.getAttribute('data-bonus-mssv');
          const value = Attendance.setSessionBonus(cls, session.id, mssv, inp.value);
          inp.value = value === null ? '' : formatBonus(value);
          saveState();
        });
      });
    } else {
      // Bảng tổng hợp toàn khóa (Matrix View)
      const sessionHeaders = cls.sessions.map(s => `<th style="text-align:center;" title="${esc(s.title)} - ${esc(s.date)}">B${esc(s.index)}<br/><span style="font-size:10px;font-weight:500;">${esc(String(s.date).slice(0, 5))}</span></th>`).join('');
      thead.innerHTML = `
        <tr>
          <th>STT</th>
          <th>Mã SV</th>
          <th>Họ và tên</th>
          ${sessionHeaders}
          <th style="text-align:center;">Có mặt</th>
          <th style="text-align:center;">Đi trễ</th>
          <th style="text-align:center;">Vắng CP</th>
          <th style="text-align:center;">Vắng KP</th>
          <th style="text-align:center;">Tổng điểm cộng</th>
          <th style="text-align:center;">Điểm CC (10)</th>
        </tr>
      `;

      const labelMap = { P: 'P', L: 'Trễ', E: 'CP', A: 'KP' };
      const titleMap = {
        P: 'Có mặt',
        L: 'Đi trễ',
        E: 'Vắng có phép',
        A: 'Vắng không phép'
      };

      tbody.innerHTML = filteredStudents.map(st => {
        const summary = Stats.computeStudentCourseSummary(cls, st);
        const cells = summary.cells.map(cell => {
          const stCode = cell.status;
          const badgeClass = stCode ? `matrix-${stCode}` : 'matrix-none';
          const shortLabel = stCode ? (labelMap[stCode] || stCode) : '·';
          const cellTitle = stCode ? `${cell.title} (${cell.date}): ${titleMap[stCode]}${cell.note ? ' - ' + cell.note : ''}` : `${cell.title}: Chưa điểm danh`;
          return `<td style="text-align:center;" title="${esc(cellTitle)}"><span class="matrix-cell ${badgeClass}" style="width:auto; min-width:26px; padding:0 4px;">${shortLabel}</span></td>`;
        }).join('');

        return `
          <tr>
            <td>${esc(summary.stt)}</td>
            <td><span class="mssv-code">${esc(summary.mssv)}</span></td>
            <td style="font-weight:600;">${esc(summary.fullName)}</td>
            ${cells}
            <td style="text-align:center; font-weight:700; color:#047857;">${summary.countP}</td>
            <td style="text-align:center; font-weight:700; color:#b45309;">${summary.countL}</td>
            <td style="text-align:center; font-weight:700; color:#4338ca;">${summary.countE}</td>
            <td style="text-align:center; font-weight:700; color:#b91c1c;">${summary.countA}</td>
            <td style="text-align:center; font-weight:800; color:#7c3aed;">${summary.totalBonus > 0 ? esc(formatBonus(summary.totalBonus)) : '—'}</td>
            <td style="text-align:center; font-weight:800; color:#1d4ed8;">${summary.score10}</td>
          </tr>
        `;
      }).join('');
    }
  }

  // ================== ĐIỂM DANH QR ĐỘNG (MODAL GIẢNG VIÊN) ==================
  let qrTimerId = null;
  let qrSettingsInputTimer = null;
  let lastRenderedSlot = -1;

  function isFileMode() {
    return window.location.protocol === 'file:';
  }

  function getQrBaseUrl() {
    const input = document.getElementById('qrBaseUrlInput');
    const typed = (input && input.value ? input.value : '').trim().replace(/\/+$/, '');
    if (typed) return typed;
    if (state.lanServerOrigin) return String(state.lanServerOrigin).replace(/\/+$/, '');
    if (isFileMode()) return '';
    return window.location.href.split('?')[0];
  }

  function getQrStudentUrl(cls, session, slotIndex, token) {
    const baseUrl = getQrBaseUrl();
    const qrMode = document.getElementById('qrStatusModeSelect')?.value || 'P';
    const sep = baseUrl.includes('?') ? '&' : '?';
    const params = new URLSearchParams();
    params.set('mode', 'student');
    params.set('c', cls.id);
    params.set('s', session.id);
    params.set('m', qrMode);
    params.set('rot', String(state.qrRotateSec));
    params.set('fill', String(state.qrFillSec));
    params.set('ts', String(slotIndex));
    params.set('t', token);
    if (state.qrPaused) params.set('p', '1');
    return baseUrl + sep + params.toString();
  }

  function getQrPreviewUrl() {
    const cls = getCurrentClass();
    const session = getCurrentSession(cls);
    if (!cls || !session) return null;
    const slot = getCurrentSlotIndex();
    let url = getQrStudentUrl(cls, session, slot, computeSlotToken(cls.id, session.id, slot));
    if (url.charAt(0) === '?') {
      // Trang mở bằng file: vẫn tạo link đầy đủ để dùng trên máy này.
      url = window.location.href.split('?')[0] + url;
    }
    return url;
  }

  /** Đồng bộ các nhãn hiển thị thời gian trên giao diện với state. */
  function syncQrSettingsUI() {
    const cfg = Token.normalizeSettings(state.qrRotateSec, state.qrFillSec);
    state.qrRotateSec = cfg.qrRotateSec;
    state.qrFillSec = cfg.qrFillSec;
    const desc = Token.describeSettings(state.qrRotateSec, state.qrFillSec);

    const rotInput = document.getElementById('qrRotateSecInput');
    const fillInput = document.getElementById('qrFillSecInput');
    if (rotInput && document.activeElement !== rotInput) rotInput.value = cfg.qrRotateSec;
    if (fillInput && document.activeElement !== fillInput) fillInput.value = cfg.qrFillSec;

    const rotBadge = document.getElementById('qrRotateBadge');
    const fillBadge = document.getElementById('qrFillBadge');
    if (rotBadge) rotBadge.textContent = cfg.qrRotateSec + 's';
    if (fillBadge) fillBadge.textContent = cfg.qrFillSec + 's';

    const summary = document.getElementById('qrSettingsSummary');
    if (summary) summary.textContent = desc.rotateText + ' • ' + desc.fillText;

    const allowInput = document.getElementById('qrAllowUnknownInput');
    if (allowInput) allowInput.checked = Boolean(state.allowUnknownCheckin);

    const baseInput = document.getElementById('qrBaseUrlInput');
    if (baseInput && !baseInput.value && state.qrBaseUrl) baseInput.value = state.qrBaseUrl;

    const pauseBtn = document.getElementById('btnTogglePauseQr');
    if (pauseBtn) pauseBtn.textContent = state.qrPaused ? '▶ Tiếp tục' : '⏸ Tạm dừng';

    const launchBtn = document.getElementById('btnLaunchQR');
    if (launchBtn) launchBtn.innerHTML = '<span>📲</span> Tạo Mã QR Điểm Danh (Đổi ' + cfg.qrRotateSec + 's)';
  }

  function updateQrNetworkWarning() {
    const el = document.getElementById('qrNetworkWarning');
    if (!el) return;
    let message = '';
    const baseUrl = getQrBaseUrl();
    if (isFileMode()) {
      message = '⚠️ Trang đang mở trực tiếp từ file. Điện thoại KHÔNG quét được mã. Hãy chạy Chay-App-Diem-Danh.bat rồi mở địa chỉ http://localhost:8080 (hoặc địa chỉ LAN hiện trên cửa sổ đen).';
    } else if (!baseUrl) {
      message = '⚠️ Chưa có địa chỉ máy chủ. Hãy chạy Chay-App-Diem-Danh.bat để hệ thống tự điền địa chỉ LAN.';
    } else if (/^(https?:\/\/)?(localhost|127\.0\.0\.1)(:|\/|$)/i.test(baseUrl)) {
      message = '⚠️ Địa chỉ "' + baseUrl + '" chỉ dùng được trên máy tính này. Cùng Wi-Fi hãy dùng địa chỉ LAN dạng http://192.168.x.x:8080; khác mạng/4G hãy dán địa chỉ công khai (Cloudflare Tunnel/ngrok).';
    } else if (/^https?:\/\/(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(baseUrl)) {
      message = 'ℹ️ Địa chỉ Wi-Fi (LAN) chỉ dùng được khi điện thoại cùng Wi-Fi với máy tính. Muốn sinh viên dùng 4G hoặc mạng khác: bật công tắc 📶 ở trên.';
    } else if (!/^https?:\/\//i.test(baseUrl)) {
      message = '⚠️ Địa chỉ máy chủ phải bắt đầu bằng http:// hoặc https://';
    }
    el.textContent = message;
    el.style.display = message ? 'block' : 'none';
  }

  /** Áp dụng thay đổi thời gian từ 2 ô nhập, lưu lại và làm mới QR ngay. */
  function commitQrSettingsFromInputs() {
    const rotInput = document.getElementById('qrRotateSecInput');
    const fillInput = document.getElementById('qrFillSecInput');
    if (!rotInput || !fillInput) return;
    const cfg = Token.normalizeSettings(rotInput.value, fillInput.value);
    const changed = cfg.qrRotateSec !== state.qrRotateSec || cfg.qrFillSec !== state.qrFillSec;
    const wasRotateChanged = cfg.qrRotateSec !== state.qrRotateSec;

    state.qrRotateSec = cfg.qrRotateSec;
    state.qrFillSec = cfg.qrFillSec;
    rotInput.value = cfg.qrRotateSec;
    fillInput.value = cfg.qrFillSec;
    saveState();
    syncQrSettingsUI();
    updateQrNetworkWarning();

    if (changed && qrTimerId) {
      // Đổi chu kỳ => mã hiện tại phải được tạo lại theo chu kỳ mới ngay lập tức.
      lastRenderedSlot = -1;
      updateQrTick();
    }
    if (changed) {
      showToast('⏱️ Đã cập nhật: ' + (wasRotateChanged ? 'QR đổi mỗi ' + cfg.qrRotateSec + 's' : '') +
        (wasRotateChanged && cfg.qrFillSec ? ' • ' : '') +
        'SV có ' + cfg.qrFillSec + 's để điền thông tin', '#2563eb');
    }
  }

  function setQrSettingValue(field, value) {
    const el = document.getElementById(field);
    if (!el) return;
    el.value = value;
    commitQrSettingsFromInputs();
  }

  function toggleQrPause() {
    state.qrPaused = !state.qrPaused;
    lastRenderedSlot = -1;
    if (qrTimerId) updateQrTick();
    syncQrSettingsUI();
    showToast(state.qrPaused
      ? '⏸ Đã tạm dừng đổi mã. Mã hiện tại giữ nguyên cho đến khi bấm Tiếp tục.'
      : '▶ Đã tiếp tục đổi mã QR theo chu kỳ ' + state.qrRotateSec + 's.', '#f59e0b');
  }

  function openQrModal() {
    const cls = getCurrentClass();
    const session = getCurrentSession(cls);
    if (!cls || !session) return;

    document.getElementById('qrModalCourseTitle').textContent = cls.courseName;
    document.getElementById('qrModalSessionSub').textContent =
      'Lớp ' + cls.classCode + ' • ' + session.title + ' (' + session.dayOfWeek + ', ' + session.date + ')' + (cls.room ? ' • ' + cls.room : '');

    const baseInput = document.getElementById('qrBaseUrlInput');
    if (baseInput && !baseInput.value) {
      baseInput.value = state.qrBaseUrl || state.lanServerOrigin || (isFileMode() ? '' : window.location.origin);
    }
    // Mỗi lần mở bảng QR: đẩy danh sách lớp mới nhất lên server cho điện thoại.
    scheduleStateSync(true);
    setTimeout(verifyServerState, 900);

    state.qrPaused = false;
    syncQrSettingsUI();
    updateQrNetworkWarning();
    lastRenderedSlot = -1;
    updateQrTick();
    renderQrLiveFeed();

    const modal = document.getElementById('qrModal');
    if (!modal.open) modal.showModal();

    if (qrTimerId) clearInterval(qrTimerId);
    qrTimerId = setInterval(updateQrTick, 100);
    if (isFileMode()) {
      showToast('⚠️ Đang mở bằng file: hãy chạy Chay-App-Diem-Danh.bat để điện thoại quét được mã QR.', '#f59e0b');
    }
  }

  function openQrSettings() {
    const modal = document.getElementById('settingsModal');
    if (!modal) return;
    syncQrSettingsUI();
    updateQrNetworkWarning();
    if (!modal.open) modal.showModal();
    verifyServerState();
    // Đưa con trỏ vào ô chu kỳ để gõ ngay.
    setTimeout(function () {
      const input = document.getElementById('qrRotateSecInput');
      if (input) {
        input.focus();
        if (typeof input.select === 'function') input.select();
      }
    }, 150);
  }

  function closeQrSettings() {
    const modal = document.getElementById('settingsModal');
    if (modal && modal.open) modal.close();
  }

  function closeQrModal() {
    if (qrTimerId) {
      clearInterval(qrTimerId);
      qrTimerId = null;
    }
    // Đóng bảng QR = kết thúc phiên điểm danh: không giữ trạng thái tạm dừng.
    state.qrPaused = false;
    syncQrSettingsUI();
    const modal = document.getElementById('qrModal');
    if (modal && modal.open) modal.close();
  }

  function drawQrForSlot(slotIndex) {
    const cls = getCurrentClass();
    const session = getCurrentSession(cls);
    if (!cls || !session) return;
    lastRenderedSlot = slotIndex;

    const token = computeSlotToken(cls.id, session.id, slotIndex);
    document.getElementById('qrCurrentTokenText').textContent = '#' + token;

    const studentUrl = getQrStudentUrl(cls, session, slotIndex, token);
    const svgContainer = document.getElementById('qrSvgContainer');
    if (!svgContainer) return;

    if (!getQrBaseUrl()) {
      svgContainer.innerHTML = '<div style="color:#b91c1c; font-size:12px; padding:16px; text-align:center; background:#fff; line-height:1.6;">Chưa có địa chỉ máy chủ.<br/>Hãy chạy <strong>Chay-App-Diem-Danh.bat</strong><br/>để điện thoại quét được mã.</div>';
      return;
    }

    try {
      svgContainer.innerHTML = window.FastQR.toSVG(studentUrl, {
        margin: 2,
        darkColor: '#0f172a',
        lightColor: '#ffffff'
      });
    } catch (err) {
      console.error('QR error:', err);
      svgContainer.innerHTML = '<div style="color:#b91c1c; font-size:12px; padding:16px; text-align:center; background:#fff;">Không tạo được mã QR.<br/>' + esc(err.message) + '</div>';
    }

    const frame = document.getElementById('qrFrameBox');
    frame.classList.add('qr-pulse');
    setTimeout(() => frame.classList.remove('qr-pulse'), 220);
  }

  function updateQrTick() {
    const cls = getCurrentClass();
    const session = getCurrentSession(cls);
    if (!cls || !session) return;

    const countdownEl = document.getElementById('qrCountdownSeconds');
    const progressEl = document.getElementById('qrProgressBar');

    if (state.qrPaused) {
      if (countdownEl) countdownEl.textContent = 'Đang dừng';
      if (progressEl) progressEl.style.width = '100%';
      if (lastRenderedSlot === -1) drawQrForSlot(getCurrentSlotIndex());
      return;
    }

    const intervalMs = getQrIntervalMs();
    const now = Date.now();
    const slotIndex = Math.floor(now / intervalMs);
    const elapsedMs = now % intervalMs;
    const remainingSec = ((intervalMs - elapsedMs) / 1000).toFixed(1);
    const pct = Math.max(0, Math.min(100, ((intervalMs - elapsedMs) / intervalMs) * 100));

    if (countdownEl) countdownEl.textContent = remainingSec + 's';
    if (progressEl) progressEl.style.width = pct + '%';

    if (slotIndex !== lastRenderedSlot) {
      drawQrForSlot(slotIndex);
    }
  }

  function renderQrLiveFeed() {
    const cls = getCurrentClass();
    const session = getCurrentSession(cls);
    if (!cls || !session) return;

    const attMap = cls.attendance[session.id] || {};
    const bonusMap = (cls.bonus && cls.bonus[session.id]) || {};
    const entries = Object.entries(attMap)
      .filter(([, rec]) => rec.status === 'P' || rec.status === 'L' || rec.status === 'E')
      .map(([mssv, rec]) => {
        const st = cls.students.find(s => s.mssv === mssv) || { mssv: mssv, fullName: mssv, stt: '-', classSv: '' };
        return { st: st, rec: rec, bonus: bonusMap[mssv] };
      })
      .reverse();

    document.getElementById('qrLiveCheckedCount').textContent = entries.length;
    document.getElementById('qrLiveTotalCount').textContent = cls.students.length;

    const listEl = document.getElementById('qrLiveFeedList');
    if (!listEl) return;

    if (entries.length === 0) {
      listEl.innerHTML = `
        <div style="text-align:center; padding: 38px 16px; color:#64748b; font-size:13px;">
          <div style="font-size:28px; margin-bottom:8px;">📱</div>
          Chưa có sinh viên nào quét mã trong buổi này.<br/>
          Mã QR đang đổi mỗi <strong>${state.qrRotateSec}s</strong>; sinh viên quét mã và điền <strong>MSSV + Họ tên</strong> sẽ hiện trực tiếp tại đây.
        </div>
      `;
      return;
    }

    const badgeText = {
      P: '✓ Có mặt',
      L: '⏰ Đi trễ',
      E: '📝 Vắng có phép'
    };

    listEl.innerHTML = entries.map(({ st, rec, bonus }) => `
      <div class="live-feed-item">
        <div>
          <div style="font-weight:700; color:#065f46; font-size:13.5px;">
            ${esc(st.stt)}. ${esc(st.fullName)}
            ${st.classSv === 'Bổ sung' ? '<span class="bonus-badge">Bổ sung</span>' : ''}
          </div>
          <div style="font-size:12px; color:#047857;">
            MSSV: <strong>${esc(st.mssv)}</strong>${st.classSv && st.classSv !== 'Bổ sung' ? ' • Lớp: ' + esc(st.classSv) : ''}
            ${bonus !== undefined ? ' • ⭐ Điểm cộng: +' + esc(formatBonus(bonus)) : ''}
            ${rec.note ? '<br/><span style="color:#b45309;">📌 Lý do: ' + esc(rec.note) + '</span>' : ''}
          </div>
        </div>
        <div style="text-align:right;">
          <span class="checkin-badge-qr">${badgeText[rec.status] || '✓ Có mặt'}</span>
          <div style="font-size:11px; color:#047857; margin-top:3px;">
            ${esc(rec.time)} ${rec.token ? '• #' + esc(rec.token) : ''}
          </div>
        </div>
      </div>
    `).join('');
  }

  // ================== CHẾ ĐỘ CỔNG SINH VIÊN QUÉT QR (?mode=student) ==================
  let studentVerifiedSession = {
    isValid: false,
    lockedToken: '',
    lockedSlot: 0,
    expiresAt: 0,
    classId: '',
    sessionId: ''
  };

  let studentFillTimerId = null;
  let studentSubmitted = false;
  let studentServerInfo = { reachable: false, classCount: 0, classFound: false, error: '' };
  // Giờ server (máy giảng viên) − giờ điện thoại. Mã QR được sinh theo giờ máy giảng viên,
  // nên điện thoại chạy nhanh/chậm vẫn kiểm tra đúng nếu cộng thêm độ lệch này.
  let serverClockOffsetMs = 0;

  async function syncServerClock() {
    if (isFileMode()) return;
    try {
      const t0 = Date.now();
      const resp = await fetch('/api/info', { cache: 'no-store' });
      const t1 = Date.now();
      if (!resp.ok) return;
      const info = await resp.json();
      const serverTime = Number(info && info.serverTime);
      if (!Number.isFinite(serverTime) || serverTime <= 0) return;
      // Giả định đường đi và về mất thời gian bằng nhau.
      serverClockOffsetMs = Math.round(serverTime + (t1 - t0) / 2 - t1);
    } catch (_) { /* không đo được thì dùng giờ điện thoại */ }
  }

  function serverNow() {
    return Date.now() + serverClockOffsetMs;
  }

  /**
   * Trang sinh viên mở trên điện thoại không có localStorage của giảng viên.
   * Lấy danh sách lớp mới nhất từ server để hiển thị đúng lớp và đối chiếu MSSV.
   */
  async function ensureStudentStateFromServer(classId) {
    studentServerInfo = { reachable: false, classCount: 0, classFound: false, error: '' };
    if (isFileMode()) {
      studentServerInfo.error = 'file-mode';
      return false;
    }
    try {
      const clockPromise = syncServerClock();
      const resp = await fetch('/api/state', { cache: 'no-store' });
      await clockPromise;
      if (!resp.ok) {
        studentServerInfo.error = 'HTTP ' + resp.status;
        return false;
      }
      const data = await resp.json();
      studentServerInfo.reachable = true;
      const rawClasses = (data && Array.isArray(data.classes)) ? data.classes : [];
      studentServerInfo.classCount = rawClasses.length;
      if (rawClasses.length === 0) return false;
      const normalized = rawClasses.map(normalizeClassRecord).filter(Boolean);
      if (normalized.length === 0) return false;
      state.classes = normalized;
      const cfg = Token.normalizeSettings(
        data.qrRotateSec !== undefined ? data.qrRotateSec : state.qrRotateSec,
        data.qrFillSec !== undefined ? data.qrFillSec : state.qrFillSec
      );
      state.qrRotateSec = cfg.qrRotateSec;
      state.qrFillSec = cfg.qrFillSec;
      if (typeof data.allowUnknownCheckin === 'boolean') state.allowUnknownCheckin = data.allowUnknownCheckin;
      const found = classId ? state.classes.find(c => c.id === classId) : null;
      studentServerInfo.classFound = !classId || Boolean(found);
      state.selectedClassId = found ? found.id : state.classes[0].id;
      const cls = getCurrentClass();
      state.selectedSessionId = cls && cls.sessions[0] ? cls.sessions[0].id : null;
      return Boolean(found || !classId);
    } catch (err) {
      studentServerInfo.error = (err && err.message) ? err.message : 'network';
      return false;
    }
  }

  function stopStudentFillTimer() {
    if (studentFillTimerId) {
      clearInterval(studentFillTimerId);
      studentFillTimerId = null;
    }
  }

  function setStudentBannerInvalid(message, detail) {
    stopStudentFillTimer();
    studentVerifiedSession.isValid = false;
    const banner = document.getElementById('studentTokenBanner');
    const statusText = document.getElementById('studentTokenStatusText');
    const hint = document.getElementById('studentFillHint');
    const remaining = document.getElementById('studentFillRemaining');
    const bar = document.getElementById('studentFillProgressBar');
    const submitBtn = document.getElementById('btnSubmitStudentCheckin');
    if (banner) banner.className = 'token-status-banner token-expired';
    if (statusText) statusText.textContent = message;
    if (hint) hint.textContent = detail || 'Vui lòng quét lại mã QR mới trên màn hình giảng viên.';
    if (remaining) remaining.textContent = '0s';
    if (bar) {
      bar.style.width = '0%';
      bar.style.background = '#ef4444';
    }
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.style.opacity = '0.5';
    }
  }

  function expireStudentSession() {
    setStudentBannerInvalid('⚠️ Hết thời gian điền thông tin!', 'Phiên điền Họ tên & MSSV đã hết hạn — hãy quét lại mã QR mới.');
  }

  function updateStudentFillUI() {
    const session = studentVerifiedSession;
    if (!session.isValid) return;

    const statusText = document.getElementById('studentTokenStatusText');
    const hint = document.getElementById('studentFillHint');
    const remainingEl = document.getElementById('studentFillRemaining');
    const bar = document.getElementById('studentFillProgressBar');
    const totalMs = session.fillMs || 1;
    const remainingMs = Math.max(0, session.expiresAt - Date.now());
    const remSec = Math.ceil(remainingMs / 1000);
    const pct = Math.max(0, Math.min(100, (remainingMs / totalMs) * 100));

    if (remainingMs <= 0) {
      expireStudentSession();
      return;
    }
    if (remainingEl) remainingEl.textContent = remSec + 's';
    if (bar) {
      bar.style.width = pct + '%';
      bar.style.background = pct > 50 ? '#10b981' : (pct > 20 ? '#f59e0b' : '#ef4444');
    }
    if (statusText) {
      statusText.textContent = session.directOpen
        ? '🔒 Phiên mở trực tiếp • ' + session.sessionTitle
        : '🔒 Mã QR hợp lệ • ' + session.sessionTitle;
    }
    if (hint) {
      hint.textContent = 'Bạn có ' + session.qrFillSec + ' giây để điền Họ tên & MSSV sau khi quét.';
    }
  }

  function startStudentFillCountdown() {
    stopStudentFillTimer();
    updateStudentFillUI();
    studentFillTimerId = setInterval(updateStudentFillUI, 250);
  }

  async function initStudentPortalFromUrl(params) {
    document.getElementById('teacherApp').style.display = 'none';
    document.getElementById('studentApp').style.display = 'flex';

    const classParam = (params.get('c') || '').trim();
    const sessionParam = (params.get('s') || '').trim();
    const classId = classParam || state.selectedClassId;
    const sessionId = sessionParam || state.selectedSessionId;
    const qrDefaultMode = params.get('m') === 'L' ? 'L' : 'P';
    const scannedSlot = Number(params.get('ts'));
    const scannedToken = (params.get('t') || '').trim().toUpperCase();
    const paused = params.get('p') === '1';

    // Link QR có ghi chu kỳ & thời gian điền; link cũ không có thì dùng cấu hình đang lưu.
    const rotParam = params.get('rot');
    const fillParam = params.get('fill');
    const cfg = Token.normalizeSettings(
      rotParam !== null ? rotParam : state.qrRotateSec,
      fillParam !== null ? fillParam : state.qrFillSec
    );
    const allowUnknown = Boolean(state.allowUnknownCheckin);

    const cls = state.classes.find(c => c.id === classId) || (classParam ? null : getCurrentClass());

    const banner = document.getElementById('studentTokenBanner');
    const statusText = document.getElementById('studentTokenStatusText');
    const codeBadge = document.getElementById('studentTokenCodeBadge');
    const hint = document.getElementById('studentFillHint');
    const submitBtn = document.getElementById('btnSubmitStudentCheckin');
    const form = document.getElementById('studentCheckinForm');
    const mssvInput = document.getElementById('studentMssvInput');
    const nameInput = document.getElementById('studentNameInput');
    const hintEl = document.getElementById('studentLookupHint');
    const retryBtn = document.getElementById('btnRetryStudentSync');

    if (!cls) {
      if (codeBadge) codeBadge.textContent = scannedToken ? '#' + scannedToken : '#------';
      let detail;
      if (!studentServerInfo.reachable) {
        detail = 'Không kết nối được máy chủ. Địa chỉ trong mã QR phải mở được từ điện thoại (' +
          (studentServerInfo.error === 'file-mode' ? 'trang đang mở bằng file, không có server' : 'kiểm tra server đang chạy và địa chỉ QR') + ').';
      } else if (studentServerInfo.classCount === 0) {
        detail = 'Máy chủ chưa nhận danh sách lớp. Trên máy giảng viên: mở ⚙️ Cài đặt thời gian → bấm "Đồng bộ lại danh sách lớp", rồi bấm Thử lại.';
      } else {
        detail = 'Máy chủ có ' + studentServerInfo.classCount + ' lớp nhưng không có mã lớp trong QR. Hãy tạo lại mã QR sau khi nhập lớp.';
      }
      document.getElementById('stCourseName').textContent = 'Không tìm thấy lớp học phần';
      document.getElementById('stSessionInfo').textContent = studentServerInfo.reachable
        ? ('Máy chủ trả về ' + studentServerInfo.classCount + ' lớp')
        : 'Không kết nối được máy chủ';
      document.getElementById('stScheduleInfo').textContent = 'Đang mở: ' + window.location.origin;
      setStudentBannerInvalid('⚠️ Không tìm thấy lớp học phần này', detail);
      if (form) form.style.display = 'none';
      if (retryBtn) {
        retryBtn.style.display = 'block';
        retryBtn.onclick = function () { window.location.reload(); };
      }
      return;
    }

    if (retryBtn) retryBtn.style.display = 'none';

    const session = cls.sessions.find(s => s.id === sessionId);
    if (!session) {
      setStudentBannerInvalid(
        '⚠️ Không tìm thấy buổi học này',
        'Buổi học có thể đã bị xóa. Vui lòng quét lại mã QR mới trên màn hình giảng viên.'
      );
      if (form) form.style.display = 'none';
      if (retryBtn) {
        retryBtn.style.display = 'block';
        retryBtn.onclick = function () { window.location.reload(); };
      }
      return;
    }

    document.getElementById('stCourseName').textContent = cls.courseName;
    document.getElementById('stSessionInfo').textContent = 'Lớp: ' + cls.classCode + ' • ' + session.title + ' (' + session.date + ')';
    document.getElementById('stScheduleInfo').textContent =
      [cls.dayOfWeek, cls.periods, cls.room].filter(Boolean).join(', ');
    document.getElementById('stScheduleInfo').textContent += allowUnknown ? ' • Cho phép MSSV ngoài danh sách' : ' • Chỉ SV có trong danh sách Excel';

    const fillHintEl = document.getElementById('studentFooterQrHint');
    if (fillHintEl) {
      fillHintEl.textContent = 'Mã QR đổi mỗi ' + cfg.qrRotateSec + ' giây • SV có ' + cfg.qrFillSec + ' giây để điền thông tin';
    }

    const baseSession = {
      isValid: false,
      directOpen: !scannedToken,
      lockedToken: scannedToken,
      lockedSlot: Number.isFinite(scannedSlot) ? scannedSlot : 0,
      expiresAt: 0,
      fillMs: cfg.qrFillSec * 1000,
      qrRotateSec: cfg.qrRotateSec,
      qrFillSec: cfg.qrFillSec,
      allowUnknown: allowUnknown,
      paused: paused,
      classId: cls.id,
      sessionId: session.id,
      sessionTitle: session.title
    };

    if (!scannedToken) {
      // Không có mã QR: chỉ cho phép khi mở trực tiếp file trên máy giảng viên
      // (chế độ thử). Trên điện thoại/LAN bắt buộc phải quét mã.
      if (!isFileMode()) {
        studentVerifiedSession = Object.assign({}, baseSession, { isValid: false, expiresAt: 0 });
        codeBadge.textContent = '#------';
        setStudentBannerInvalid(
          '⚠️ Trang này cần được mở từ mã QR',
          'Hãy quét mã QR đang hiển thị trên màn hình giảng viên, hoặc dùng nút "Mở Form Sinh Viên" trên máy giảng viên.'
        );
        if (form) form.style.display = 'none';
        return;
      }
      // Mở thẳng form khi chạy file trên máy giảng viên — không cần mã QR.
      studentVerifiedSession = Object.assign({}, baseSession, {
        isValid: true,
        directOpen: true,
        lockedSlot: Token.slotIndex(cfg.qrRotateSec),
        lockedToken: Token.computeToken(cls.id, session.id, Token.slotIndex(cfg.qrRotateSec)),
        expiresAt: Date.now() + cfg.qrFillSec * 1000
      });
      banner.className = 'token-status-banner token-valid';
      statusText.textContent = '🔒 Phiên mở trực tiếp hợp lệ';
      codeBadge.textContent = '#' + studentVerifiedSession.lockedToken;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.style.opacity = '1';
      }
      startStudentFillCountdown();
    } else {
      const validation = Token.validateScan({
        classId: cls.id,
        sessionId: session.id,
        slot: Number.isFinite(scannedSlot) ? scannedSlot : -1,
        token: scannedToken,
        rotateSec: cfg.qrRotateSec,
        fillSec: cfg.qrFillSec,
        paused: paused,
        nowMs: serverNow(),
        localNowMs: Date.now()
      });
      if (validation.ok) {
        studentVerifiedSession = Object.assign({}, baseSession, {
          isValid: true,
          directOpen: false,
          expiresAt: validation.expiresAt
        });
        banner.className = 'token-status-banner token-valid';
        statusText.textContent = '🔒 Mã QR hợp lệ';
        codeBadge.textContent = '#' + scannedToken;
        if (hint) hint.textContent = 'Bạn có ' + cfg.qrFillSec + ' giây để điền Họ tên & MSSV sau khi quét.';
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.style.opacity = '1';
        }
        startStudentFillCountdown();
      } else {
        studentVerifiedSession = Object.assign({}, baseSession, { isValid: false, expiresAt: 0 });
        codeBadge.textContent = '#' + scannedToken;
        setStudentBannerInvalid('⚠️ ' + validation.message, 'Mã QR đã đổi. Hãy quét lại mã mới đang hiển thị trên màn hình giảng viên.');
      }
    }

    // Gợi ý/kiểm tra MSSV ngay khi sinh viên nhập
    mssvInput.addEventListener('input', () => {
      const val = mssvInput.value.trim().toUpperCase();
      if (val.length < 4) {
        hintEl.style.color = '#64748b';
        hintEl.textContent = 'Nhập mã sinh viên của bạn (ví dụ: K269990001).';
        return;
      }
      const found = cls.students.find(st => String(st.mssv).toUpperCase() === val);
      if (found) {
        hintEl.style.color = '#059669';
        hintEl.innerHTML = '✓ Đã tìm thấy MSSV <strong>' + esc(found.mssv) + '</strong>' +
          (found.classSv && found.classSv !== 'Bổ sung' ? ' trong lớp ' + esc(found.classSv) : '') +
          '. Vui lòng nhập đúng Họ tên để xác nhận.';
      } else if (allowUnknown) {
        hintEl.style.color = '#d97706';
        hintEl.textContent = 'MSSV chưa có trong danh sách gốc — sẽ được ghi nhận bổ sung khi gửi.';
      } else {
        hintEl.style.color = '#dc2626';
        hintEl.textContent = 'MSSV không có trong danh sách lớp đã nhập từ Excel. Vui lòng kiểm tra lại.';
      }
    });

    attachStudentSuggestions(cls, mssvInput, nameInput);

    const typeSelect = document.getElementById('studentCheckinType');
    const noteGroup = document.getElementById('studentNoteGroup');
    const noteInput = document.getElementById('studentNoteInput');
    if (typeSelect && noteGroup) {
      typeSelect.addEventListener('change', () => {
        noteGroup.style.display = (typeSelect.value === 'L' || typeSelect.value === 'E') ? 'block' : 'none';
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (studentSubmitted) return;

      if (!studentVerifiedSession.isValid || Date.now() > studentVerifiedSession.expiresAt) {
        expireStudentSession();
        showStudentResult(false, '⏱️ Đã hết thời gian điền thông tin. Vui lòng quét lại mã QR mới trên màn hình giảng viên.');
        return;
      }

      const mssv = mssvInput.value.trim().toUpperCase();
      const fullName = nameInput.value.trim();
      const chosenType = typeSelect ? typeSelect.value : 'ATTEND';
      const finalStatus = chosenType === 'ATTEND' ? qrDefaultMode : chosenType;
      const reasonNote = noteInput ? noteInput.value.trim() : '';
      const bonusEl = document.getElementById('studentBonusInput');
      const bonusValue = bonusEl ? parseBonus(bonusEl.value) : null;

      if (!mssv || !fullName) {
        showStudentResult(false, 'Vui lòng nhập đầy đủ MSSV và Họ tên.');
        return;
      }

      const payload = {
        classId: studentVerifiedSession.classId,
        sessionId: studentVerifiedSession.sessionId,
        mssvRaw: mssv,
        fullNameRaw: fullName,
        status: finalStatus,
        note: reasonNote,
        bonus: bonusValue,
        method: 'QR',
        token: studentVerifiedSession.lockedToken,
        allowUnknown: studentVerifiedSession.allowUnknown,
        slot: studentVerifiedSession.lockedSlot,
        rot: studentVerifiedSession.qrRotateSec,
        fill: studentVerifiedSession.qrFillSec,
        paused: Boolean(studentVerifiedSession.paused)
      };

      // 1) Kiểm tra danh sách + họ tên trước khi gửi
      let dry = null;
      try {
        dry = recordStudentCheckin(Object.assign({}, payload, { dryRun: true }));
      } catch (err) {
        showStudentResult(false, 'Lỗi kiểm tra dữ liệu: ' + esc(err.message));
        return;
      }
      if (!dry || !dry.ok) {
        showStudentResult(false, esc((dry && dry.message) || 'Không thể xác nhận điểm danh.'));
        return;
      }

      // 2) Gửi sang server LAN để máy giảng viên nhận ngay
      if (!isFileMode()) {
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = '⏳ Đang gửi...';
        }
        let serverRes = null;
        try {
          const resp = await fetch('/api/checkin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          if (resp.ok) serverRes = await resp.json();
        } catch (_) { serverRes = null; }

        if (!serverRes || !serverRes.ok) {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = '✅ Gửi Điểm Danh Ngay';
          }
          showStudentResult(false, '📡 Chưa gửi được tới máy giảng viên. Kiểm tra kết nối mạng và địa chỉ máy chủ trong mã QR, rồi bấm gửi lại.');
          return;
        }
      }

      // 3) Ghi nhận trên máy này (đồng bộ tab cùng trình duyệt)
      const localRes = recordStudentCheckin(payload);
      const finalRes = (localRes && localRes.ok) ? localRes : dry;
      const alreadyText = finalRes.alreadyChecked ? ' (đã cập nhật lại)' : '';

      studentSubmitted = true;
      stopStudentFillTimer();
      banner.className = 'token-status-banner token-valid';
      statusText.textContent = '✅ Đã ghi nhận điểm danh';
      if (hint) hint.textContent = 'Bạn có thể đóng trang này.';
      const remainingEl = document.getElementById('studentFillRemaining');
      if (remainingEl) remainingEl.textContent = '✓';
      const bar = document.getElementById('studentFillProgressBar');
      if (bar) {
        bar.style.width = '100%';
        bar.style.background = '#10b981';
      }

      const statusTextMap = { P: 'Có mặt đúng giờ', L: 'Đi trễ', E: 'Vắng có phép' };
      const bonusText = bonusValue !== null
        ? '<br/><span style="font-size:12px;">⭐ Điểm cộng: +' + esc(formatBonus(bonusValue)) + '</span>'
        : '';
      showStudentResult(true,
        '🎉 Xác nhận thành công' + alreadyText + ': <strong>' + esc(statusTextMap[finalStatus] || 'Có mặt') + '</strong>!<br/>' +
        '<strong>' + esc(finalRes.student.fullName) + '</strong> (' + esc(finalRes.student.mssv) + ')<br/>' +
        '<span style="font-size:12px;">' + esc(session.title) + ' • ' + esc(session.date) + '</span>' +
        bonusText
      );
      form.style.display = 'none';
    });
  }

  // ================== GỢI Ý TÊN / MSSV KHI SINH VIÊN NHẬP ==================
  const SUGGEST_LIMIT = 6;

  /** Tìm SV theo MSSV (khớp đầu/giữa mã) hoặc họ tên (không dấu, khớp từng từ). */
  function findStudentSuggestions(students, query, field) {
    const raw = String(query || '').trim();
    if (!raw) return [];
    if (field === 'mssv') {
      const q = raw.toUpperCase();
      if (q.length < 2) return [];
      const starts = [];
      const contains = [];
      students.forEach(function (st) {
        const code = String(st.mssv || '').toUpperCase();
        const idx = code.indexOf(q);
        if (idx === 0) starts.push(st);
        else if (idx > 0) contains.push(st);
      });
      return starts.concat(contains).slice(0, SUGGEST_LIMIT);
    }
    const q = normalizeVi(raw);
    if (q.length < 2) return [];
    const words = q.split(' ');
    const scored = [];
    students.forEach(function (st) {
      const name = normalizeVi(st.fullName);
      const nameWords = name.split(' ');
      // Mỗi từ gõ vào phải là đầu của một từ trong họ tên ("van a" → "Nguyễn Văn An").
      const ok = words.every(function (w) {
        return nameWords.some(function (nw) { return nw.indexOf(w) === 0; });
      });
      if (!ok) return;
      const first = normalizeVi(st.lastName || nameWords[nameWords.length - 1]);
      const score = (name.indexOf(q) === 0 ? 0 : 1) + (first.indexOf(words[words.length - 1]) === 0 ? 0 : 1);
      scored.push({ st: st, score: score });
    });
    scored.sort(function (a, b) {
      return a.score - b.score || String(a.st.fullName).localeCompare(String(b.st.fullName), 'vi');
    });
    return scored.slice(0, SUGGEST_LIMIT).map(function (x) { return x.st; });
  }

  function attachStudentSuggestions(cls, mssvInput, nameInput) {
    const students = (cls && Array.isArray(cls.students)) ? cls.students : [];
    if (!students.length || !mssvInput || !nameInput) return;

    function makeBox(input, field) {
      const group = input.closest('.form-group') || input.parentNode;
      group.classList.add('has-suggest');
      const box = document.createElement('div');
      box.className = 'student-suggest';
      box.setAttribute('role', 'listbox');
      box.style.display = 'none';
      input.insertAdjacentElement('afterend', box);
      input.setAttribute('autocomplete', 'off');
      input.setAttribute('aria-autocomplete', 'list');

      let items = [];
      let active = -1;

      function hide() {
        box.style.display = 'none';
        box.innerHTML = '';
        items = [];
        active = -1;
      }

      function pick(st) {
        mssvInput.value = st.mssv;
        nameInput.value = st.fullName;
        hide();
        // Cập nhật dòng kiểm tra MSSV bên dưới ô nhập.
        mssvInput.dispatchEvent(new Event('input', { bubbles: true }));
        hideAll();
        const next = document.getElementById('studentCheckinType') || document.getElementById('btnSubmitStudentCheckin');
        if (next && typeof next.focus === 'function') next.focus();
      }

      function highlight() {
        Array.prototype.forEach.call(box.children, function (el, i) {
          el.classList.toggle('active', i === active);
        });
      }

      function render() {
        items = findStudentSuggestions(students, input.value, field);
        // Đã gõ đúng và đủ một SV thì không cần gợi ý nữa.
        if (items.length === 1 && (
          (field === 'mssv' && String(items[0].mssv).toUpperCase() === input.value.trim().toUpperCase()) ||
          (field === 'name' && normalizeVi(items[0].fullName) === normalizeVi(input.value)))) {
          items = [];
        }
        if (!items.length) { hide(); return; }
        active = -1;
        box.innerHTML = items.map(function (st, i) {
          return '<div class="student-suggest-item" role="option" data-i="' + i + '">' +
            '<span class="student-suggest-name">' + esc(st.fullName) + '</span>' +
            '<span class="student-suggest-mssv">' + esc(st.mssv) + '</span></div>';
        }).join('');
        box.style.display = 'block';
      }

      // pointerdown chạy trước blur của ô nhập nên bấm vào gợi ý không bị mất.
      box.addEventListener('pointerdown', function (ev) {
        const el = ev.target.closest('.student-suggest-item');
        if (!el) return;
        ev.preventDefault();
        const st = items[Number(el.getAttribute('data-i'))];
        if (st) pick(st);
      });
      input.addEventListener('input', function (ev) {
        if (ev.isTrusted === false) return;
        render();
      });
      input.addEventListener('focus', render);
      input.addEventListener('blur', function () { setTimeout(hide, 120); });
      input.addEventListener('keydown', function (ev) {
        if (!items.length) return;
        if (ev.key === 'ArrowDown') { active = (active + 1) % items.length; highlight(); ev.preventDefault(); }
        else if (ev.key === 'ArrowUp') { active = (active - 1 + items.length) % items.length; highlight(); ev.preventDefault(); }
        else if (ev.key === 'Enter' && active >= 0) { pick(items[active]); ev.preventDefault(); }
        else if (ev.key === 'Escape') { hide(); }
      });
      return { hide: hide };
    }

    const boxes = [makeBox(mssvInput, 'mssv'), makeBox(nameInput, 'name')];
    function hideAll() { boxes.forEach(function (b) { if (b) b.hide(); }); }
  }

  function showStudentResult(ok, htmlMsg) {
    const box = document.getElementById('studentResultBox');
    if (!box) return;
    box.style.display = 'block';
    if (ok) {
      box.style.background = '#ecfdf5';
      box.style.border = '1px solid #6ee7b7';
      box.style.color = '#065f46';
    } else {
      box.style.background = '#fef2f2';
      box.style.border = '1px solid #fca5a5';
      box.style.color = '#991b1b';
    }
    box.innerHTML = htmlMsg;
  }

  // ================== NHẬP & XUẤT FILE EXCEL / CSV ==================
  let pendingImport = null;

  function readFileAsArrayBuffer(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Không đọc được file.'));
      reader.readAsArrayBuffer(file);
    });
  }

  /** Đọc CSV: ưu tiên UTF-8, tự chuyển sang Windows-1258 nếu file lưu kiểu ANSI cũ. */
  async function readTextSmart(file) {
    const buffer = await readFileAsArrayBuffer(file);
    const bytes = new Uint8Array(buffer);
    if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
      return new TextDecoder('utf-8').decode(bytes.subarray(3));
    }
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (_) { /* không phải UTF-8 */ }
    try {
      return new TextDecoder('windows-1258').decode(bytes);
    } catch (_) { /* trình duyệt không hỗ trợ */ }
    return new TextDecoder('utf-8').decode(bytes);
  }

  async function handleFileUpload(file) {
    if (!file) return;
    const ext = String(file.name).split('.').pop().toLowerCase();
    showToast('⏳ Đang đọc file ' + file.name + '...', '#2563eb');

    try {
      let sheets = [];

      if (ext === 'xlsx' || ext === 'xls') {
        if (ext === 'xls' && typeof window.XLSX === 'undefined') {
          showToast('File .xls (Excel 97-2003) chưa đọc trực tiếp được. Mở file bằng Excel rồi Lưu thành .xlsx hoặc .csv.', '#ef4444');
          return;
        }
        const buffer = await readFileAsArrayBuffer(file);
        if (typeof window.XLSX !== 'undefined') {
          const workbook = window.XLSX.read(new Uint8Array(buffer), { type: 'array', cellDates: true });
          sheets = ImportParser.sheetsFromSheetJs(window.XLSX, workbook);
        } else {
          sheets = await ImportParser.sheetsFromXlsxBuffer(buffer);
        }
      } else if (ext === 'csv' || ext === 'txt') {
        const text = await readTextSmart(file);
        sheets = ImportParser.sheetsFromText(text, file.name);
      } else {
        showToast('Chỉ hỗ trợ file .xlsx, .xls, .csv hoặc .txt.', '#ef4444');
        return;
      }

      const result = buildClassFromSheets(sheets, file.name);
      showImportPreview(result, file);
    } catch (err) {
      console.error('Import error:', err);
      showToast('❌ Lỗi đọc file: ' + err.message, '#ef4444');
    }
  }

  function showImportPreview(result, file) {
    pendingImport = result;
    const modal = document.getElementById('importPreviewModal');
    const fileEl = document.getElementById('importPreviewFile');
    const body = document.getElementById('importPreviewBody');
    const confirmBtn = document.getElementById('btnConfirmImport');
    if (!modal || !body) return;

    const cls = result.cls;
    if (fileEl) {
      fileEl.textContent = file.name + (result.sheetName ? ' • Sheet: ' + result.sheetName : '') +
        (result.ok ? ' • ' + result.stats.imported + ' sinh viên' : ' • chưa đọc được sinh viên');
    }

    if (!result.ok || !cls) {
      body.innerHTML =
        '<div class="import-error-box">' +
        '<div style="font-size:28px; margin-bottom:6px;">😕</div>' +
        '<strong>Chưa đọc được danh sách sinh viên từ file này.</strong>' +
        '<p style="margin-top:8px;">File cần có một dòng tiêu đề chứa cột <strong>MSSV / Mã SV</strong> và cột <strong>Họ và tên</strong> (hoặc <strong>Họ lót</strong> + <strong>Tên</strong>).</p>' +
        '<ul style="margin:8px 0 0 18px; text-align:left;">' +
        '<li>Nếu file có nhiều sheet, hãy đặt danh sách sinh viên ở một sheet riêng.</li>' +
        '<li>File .xls cũ: mở bằng Excel → Lưu thành .xlsx hoặc .csv.</li>' +
        '<li>Có thể dùng file mẫu <code>sample-class.csv</code> trong thư mục ứng dụng.</li>' +
        '</ul>' +
        (result.warnings && result.warnings.length ? '<p style="margin-top:10px;">' + result.warnings.map(esc).join('<br/>') + '</p>' : '') +
        '</div>';
      if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.textContent = '✅ Xác nhận nhập lớp';
      }
      modal.showModal();
      return;
    }

    const infoRows = [
      ['Học phần', cls.courseName],
      ['Lớp học phần', cls.classCode],
      ['Học kỳ / Năm học', (cls.semester || '—') + ' • ' + (cls.academicYear || '—')],
      ['Lịch học', [cls.dayOfWeek, cls.periods, cls.room].filter(Boolean).join(', ')],
      ['Thời gian', (cls.startDate || '—') + ' → ' + (cls.endDate || '—')],
      ['Số buổi học', String(cls.sessions.length)],
      ['Sĩ số', result.stats.imported + ' sinh viên']
    ];

    const infoHtml = infoRows.map(row =>
      '<div class="import-info-item"><span>' + esc(row[0]) + '</span><strong>' + esc(row[1]) + '</strong></div>'
    ).join('');

    const warningHtml = (result.warnings && result.warnings.length)
      ? '<div class="import-warning-box">' + result.warnings.map(function (w) { return '⚠️ ' + esc(w); }).join('<br/>') + '</div>'
      : '';

    const previewStudents = cls.students.slice(0, 8).map(function (st) {
      return '<tr><td>' + esc(st.stt) + '</td><td><span class="mssv-code">' + esc(st.mssv) + '</span></td><td>' +
        esc(st.fullName) + '</td><td>' + esc(st.classSv || '—') + '</td><td>' + esc(st.dob || '—') + '</td></tr>';
    }).join('');

    const existingIdx = state.classes.findIndex(c =>
      c.id === cls.id || (c.classCode && cls.classCode && String(c.classCode).toLowerCase() === String(cls.classCode).toLowerCase()));

    const existingNote = existingIdx >= 0
      ? '<div class="import-existing-note">♻️ Lớp <strong>' + esc(cls.classCode) + '</strong> đã có trong ứng dụng — dữ liệu điểm danh cũ sẽ được GIỮ LẠI, danh sách sinh viên được cập nhật theo file.</div>'
      : '';

    body.innerHTML =
      existingNote +
      '<div class="import-info-grid">' + infoHtml + '</div>' +
      warningHtml +
      '<div class="import-table-title">Xem trước ' + Math.min(8, cls.students.length) + '/' + cls.students.length + ' sinh viên đầu tiên:</div>' +
      '<div class="import-table-wrap"><table class="import-preview-table"><thead><tr>' +
      '<th>STT</th><th>MSSV</th><th>Họ và tên</th><th>Lớp</th><th>Ngày sinh</th>' +
      '</tr></thead><tbody>' + previewStudents + '</tbody></table></div>';

    if (confirmBtn) {
      confirmBtn.disabled = false;
      confirmBtn.textContent = existingIdx >= 0 ? '✅ Cập nhật lớp này' : '✅ Xác nhận nhập lớp';
    }
    modal.showModal();
  }

  function closeImportPreview() {
    const modal = document.getElementById('importPreviewModal');
    if (modal && modal.open) modal.close();
  }

  function commitImportedClass() {
    if (!pendingImport || !pendingImport.ok || !pendingImport.cls) return;
    const newCls = pendingImport.cls;

    const existingIdx = state.classes.findIndex(c =>
      c.id === newCls.id || (c.classCode && newCls.classCode && String(c.classCode).toLowerCase() === String(newCls.classCode).toLowerCase()));

    let preservedAttendance = {};
    if (existingIdx >= 0) {
      preservedAttendance = state.classes[existingIdx].attendance || {};
      newCls.attendance = preservedAttendance;
      newCls.bonus = state.classes[existingIdx].bonus || {};
      state.classes[existingIdx] = newCls;
    } else {
      state.classes.unshift(newCls);
    }

    state.selectedClassId = newCls.id;
    state.selectedSessionId = newCls.sessions[0] ? newCls.sessions[0].id : null;
    saveState();
    renderAllTeacherUI();
    closeImportPreview();
    showToast('✅ Đã nhập lớp "' + newCls.courseName + '" (' + newCls.students.length + ' sinh viên, ' +
      newCls.sessions.length + ' buổi học)!');
    pendingImport = null;
  }

  function exportAttendanceToExcel() {
    const cls = getCurrentClass();
    if (!cls) return;

    const exportSettings = {
      qrRotateSec: state.qrRotateSec,
      qrFillSec: state.qrFillSec,
      allowUnknownCheckin: state.allowUnknownCheckin
    };
    const safeFileName = ExcelExport.sanitizeExportFileName(cls.classCode);
    const aoa = ExcelExport.buildAttendanceExportRows(cls, exportSettings);

    if (typeof window.XLSX !== 'undefined') {
      const ws = window.XLSX.utils.aoa_to_sheet(aoa);
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, 'DiemDanh');
      window.XLSX.writeFile(wb, `${safeFileName}.xlsx`);
      showToast(`📊 Đã xuất file Excel ${safeFileName}.xlsx`);
    } else if (window.UELXlsx) {
      // Bộ ghi .xlsx tích hợp sẵn — không cần Internet / thư viện ngoài.
      const sheets = ExcelExport.buildExportSheets(cls, exportSettings);
      window.UELXlsx.downloadWorkbook(sheets, `${safeFileName}.xlsx`);
      showToast(`📊 Đã xuất file Excel ${safeFileName}.xlsx`);
    } else {
      // Xuất CSV chuẩn UTF-8 BOM mở trực tiếp bằng Excel không lỗi font tiếng Việt
      const csvContent = ExcelExport.buildCsvContent(aoa);
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeFileName}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`📊 Đã xuất file Excel CSV ${safeFileName}.csv`);
    }
  }

  // ================== ĐỒNG BỘ VỚI SERVER LAN LOCAL ==================
  let stateSyncTimer = null;

  function setLanStatus(html) {
    const el = document.getElementById('lanStatusText');
    if (el) el.innerHTML = html;
  }

  // Địa chỉ do máy chủ tự điền vào ô QR (LAN hoặc đường hầm cũ) thì được thay bằng địa chỉ mới;
  // địa chỉ giảng viên tự gõ (ví dụ ngrok) thì giữ nguyên.
  function isAutoQrBaseUrl(url) {
    const v = String(url || '').trim().replace(/\/+$/, '');
    return !v || v === window.location.origin ||
      /^(https?:\/\/)?(localhost|127\.0\.0\.1)(:|\/|$)/i.test(v) ||
      /^https?:\/\/(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(v) ||
      /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/i.test(v) ||
      /^https:\/\/[a-z0-9-]+\.[a-z0-9.-]*pinggy[a-z0-9.-]*\.(link|net|io)$/i.test(v) ||
      // localhost.run: dịch vụ dự phòng của bản cũ — địa chỉ đã lưu vẫn phải được tự thay.
      /^https:\/\/[a-z0-9-]+(\.app)?\.lhr\.life$/i.test(v);
  }

  let serverInfoTimerId = null;
  let tunnelRequestPending = false;

  function updateTunnelToggleUI(info) {
    const input = document.getElementById('tunnelToggleInput');
    const text = document.getElementById('tunnelStatusText');
    if (!input || !text) return;
    if (!info) {
      input.disabled = true;
      text.className = 'tunnel-status';
      text.textContent = 'Cần chạy phần mềm bằng UEL-SmartAttend.exe (hoặc Chay-App-Diem-Danh.bat) để dùng chế độ 4G.';
      return;
    }
    input.disabled = tunnelRequestPending;
    if (!tunnelRequestPending) input.checked = Boolean(info.tunnelEnabled);
    const provider = info.tunnelProvider || 'Cloudflare';
    const isFallback = provider !== 'Cloudflare';
    const issueText = {
      dns: 'Cloudflare cấp địa chỉ nhưng không đưa lên Internet (lỗi phía Cloudflare)',
      unreachable: 'địa chỉ Internet không mở được từ bên ngoài',
      exited: 'chương trình đường hầm tắt ngay sau khi mở',
      noaddress: 'không nhận được địa chỉ Internet'
    }[info.tunnelIssue] || '';
    const map = {
      ready: ['good', '🟢 Đang bật • Địa chỉ Internet (' + provider + '): ' + (info.publicUrl || '') +
        (isFallback ? ' — đang dùng dịch vụ dự phòng vì Cloudflare lỗi. Lần đầu mở, sinh viên có thể thấy trang cảnh báo của Pinggy: bấm nút đỏ "Enter site" để vào. Địa chỉ tự gia hạn mỗi ~55 phút, mã QR tự cập nhật.' : '')],
      checking: ['wait', '🟡 Đã có địa chỉ (' + provider + '), đang kiểm tra điện thoại 4G có mở được không… Trong lúc này mã QR dùng địa chỉ Wi-Fi.' +
        (issueText ? ' (Vừa chuyển dịch vụ vì ' + issueText + '.)' : '')],
      starting: ['wait', '🟡 Đang mở địa chỉ Internet qua ' + provider + '… (thường mất 5–30 giây)' +
        (issueText ? ' — vừa chuyển dịch vụ vì ' + issueText + '.' : '')],
      reconnecting: ['wait', '🟡 Mạng máy tính đang chập chờn — đang tự kết nối lại. Nếu quá 2 phút, phần mềm sẽ tự mở địa chỉ mới và mã QR tự cập nhật.'],
      off: ['off', '⚪ Đang tắt • Mã QR dùng địa chỉ Wi-Fi: ' + (info.lanUrl || '')],
      missing: ['bad', '🟠 Không tìm thấy cloudflared.exe hay ssh.exe — sinh viên phải cùng Wi-Fi.'],
      error: ['bad', '🟠 Chưa mở được địa chỉ Internet (máy tính có đang vào được Internet không?). Phần mềm đang tự thử lại; cũng có thể tắt rồi bật lại.']
    };
    const entry = map[info.tunnel] || map.error;
    text.className = 'tunnel-status tunnel-' + entry[0];
    text.textContent = entry[1];
  }

  function ensureServerInfoPolling() {
    if (serverInfoTimerId) return;
    serverInfoTimerId = setInterval(function () {
      checkLocalLanServer().then(function (done) {
        if (done && serverInfoTimerId) { clearInterval(serverInfoTimerId); serverInfoTimerId = null; }
      });
    }, 3000);
  }

  async function setTunnelEnabled(enabled) {
    const input = document.getElementById('tunnelToggleInput');
    tunnelRequestPending = true;
    if (input) input.disabled = true;
    try {
      const resp = await fetch('/api/tunnel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: Boolean(enabled) })
      });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      showToast(enabled
        ? '📶 Đang bật chế độ 4G — mã QR sẽ tự đổi sang địa chỉ Internet.'
        : '📶 Đã tắt chế độ 4G — mã QR dùng địa chỉ Wi-Fi.', '#2563eb');
    } catch (_) {
      if (input) input.checked = !enabled;
      showToast('⚠️ Không đổi được chế độ 4G. Trang giảng viên phải mở trên chính máy đang chạy phần mềm (http://localhost:...).', '#ef4444');
    } finally {
      tunnelRequestPending = false;
    }
    await checkLocalLanServer();
    lastRenderedSlot = -1;
    ensureServerInfoPolling();
  }

  async function checkLocalLanServer() {
    if (isFileMode()) {
      setLanStatus('💻 Đang mở file trực tiếp — hãy chạy <code>Chay-App-Diem-Danh.bat</code> để dùng LAN.');
      return;
    }
    const firstCheck = !state.lanServerOrigin;
    try {
      const resp = await fetch('/api/info', { cache: 'no-store' });
      if (!resp.ok) throw new Error('local server not available');
      const info = await resp.json();
      const versionOk = info && info.version === EXPECTED_SERVER_VERSION;
      if (info && !versionOk && firstCheck) {
        setLanStatus('🔴 Server đang chạy <strong>bản cũ</strong> — hãy đóng cửa sổ đen và chạy lại <code>Chay-App-Diem-Danh.bat</code>.');
        showToast('⚠️ Server đang chạy bản cũ nên chưa đồng bộ được danh sách lớp. Hãy đóng cửa sổ đen và chạy lại Chay-App-Diem-Danh.bat!', '#ef4444');
      }
      if (info && info.lanUrl) {
        state.lanServerOrigin = info.lanUrl;
        const preferredUrl = info.publicUrl || info.lanUrl;
        if (versionOk) {
          if (info.publicUrl) {
            setLanStatus('🟢 Sinh viên dùng 4G/Wi-Fi bất kỳ: <strong>' + esc(info.publicUrl) + '</strong>');
          } else if (info.tunnel === 'starting' || info.tunnel === 'checking' || info.tunnel === 'reconnecting') {
            setLanStatus('🟡 Server LAN: <strong>' + esc(info.lanUrl) + '</strong> • đang mở địa chỉ Internet…');
          } else if (info.tunnel === 'off') {
            setLanStatus('🟢 Server LAN: <strong>' + esc(info.lanUrl) + '</strong> • chế độ 4G đang tắt, SV phải cùng Wi-Fi');
          } else if (info.tunnel === 'missing') {
            setLanStatus('🟠 Server LAN: <strong>' + esc(info.lanUrl) + '</strong> • thiếu cloudflared, SV phải cùng Wi-Fi');
          } else {
            setLanStatus('🟠 Server LAN: <strong>' + esc(info.lanUrl) + '</strong> • không mở được địa chỉ Internet, SV phải cùng Wi-Fi');
          }
          updateTunnelToggleUI(info);
        }
        const qrInput = document.getElementById('qrBaseUrlInput');
        if (qrInput) {
          const current = (qrInput.value || '').trim().replace(/\/+$/, '');
          if (current !== preferredUrl && isAutoQrBaseUrl(current)) {
            qrInput.value = preferredUrl;
            state.qrBaseUrl = preferredUrl;
            saveState();
            lastRenderedSlot = -1;
            if (info.publicUrl && !firstCheck) {
              showToast('🌐 Đã có địa chỉ Internet — mã QR giờ dùng được với 4G/mọi Wi-Fi.');
            }
          }
        }
        updateQrNetworkWarning();
        if (firstCheck) {
          // Đẩy danh sách lớp hiện tại lên server để điện thoại sinh viên đọc được.
          scheduleStateSync(true);
          setTimeout(verifyServerState, 900);
        }
        // Đường hầm Cloudflare có thể mở xong sau khi trang đã tải: hỏi lại định kỳ.
        const waiting = info.tunnel === 'starting' || info.tunnel === 'checking';
        if (waiting) ensureServerInfoPolling();
        return !waiting;
      }
    } catch (_) {
      if (firstCheck) setLanStatus('🟡 Chưa thấy server LAN — vẫn điểm danh được trên máy này.');
      updateTunnelToggleUI(null);
    }
    return false;
  }

  /**
   * Dữ liệu gửi lên server chỉ gồm thông tin lớp + danh sách SV + cấu hình thời gian
   * (bỏ phần điểm danh cho nhẹ). Điện thoại sinh viên dùng dữ liệu này để đối chiếu.
   */
  function buildPublicState() {
    return {
      classes: state.classes.map(function (c) {
        return {
          id: c.id,
          university: c.university,
          semester: c.semester,
          academicYear: c.academicYear,
          cohort: c.cohort,
          programType: c.programType,
          courseName: c.courseName,
          classCode: c.classCode,
          startDate: c.startDate,
          endDate: c.endDate,
          dayOfWeek: c.dayOfWeek,
          periods: c.periods,
          room: c.room,
          rawScheduleLine: c.rawScheduleLine,
          students: (c.students || []).map(function (st) {
            return {
              stt: st.stt,
              mssv: st.mssv,
              classSv: st.classSv,
              firstName: st.firstName,
              lastName: st.lastName,
              fullName: st.fullName
            };
          }),
          sessions: c.sessions || [],
          attendance: {}
        };
      }),
      qrRotateSec: state.qrRotateSec,
      qrFillSec: state.qrFillSec,
      allowUnknownCheckin: state.allowUnknownCheckin,
      updatedAt: Date.now()
    };
  }

  // ================== TỰ ĐỘNG SAO LƯU & KHÔI PHỤC KẾT QUẢ ĐIỂM DANH ==================
  // Kết quả điểm danh chỉ nằm trong trình duyệt. Sau mỗi thay đổi, gửi một bản đầy đủ cho server
  // trên chính máy này ghi ra thư mục backups (chỉ máy giảng viên đọc/ghi được, xem server.ps1).
  let backupTimer = null;
  let lastBackupText = '';
  let backupWarned = false;
  let pendingRestore = [];

  function countAllCheckins() {
    return state.classes.reduce(function (sum, c) { return sum + countClassCheckins(c); }, 0);
  }

  function scheduleBackup() {
    if (state.isStudentMode || isFileMode()) return;
    if (backupTimer) return; // không dời hẹn: lớp điểm danh dồn dập vẫn được sao lưu đều đặn
    backupTimer = setTimeout(function () { backupTimer = null; sendBackup(); }, 5000);
  }

  async function sendBackup() {
    const records = countAllCheckins();
    const text = JSON.stringify({ classes: state.classes });
    if (records === 0 || text === lastBackupText) return true;
    try {
      const resp = await fetch('/api/backup?records=' + records, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: text
      });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      lastBackupText = text;
      backupWarned = false;
      return true;
    } catch (_) {
      if (!backupWarned) {
        backupWarned = true;
        showToast('⚠️ Chưa sao lưu được kết quả điểm danh ra máy. Nên bấm "Xuất Excel Điểm Danh" để giữ một bản.', '#f59e0b');
      }
      setTimeout(scheduleBackup, 25000);
      return false;
    }
  }

  async function fetchBackupList() {
    const resp = await fetch('/api/backups', { cache: 'no-store' });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const data = await resp.json();
    return { folder: data.folder || '', items: Array.isArray(data.items) ? data.items : [] };
  }

  /** Lúc mở trang: nếu bản sao lưu gần nhất có nhiều kết quả hơn thì dữ liệu vừa bị mất → báo ngay. */
  async function checkBackupOnStart() {
    if (isFileMode()) return;
    try {
      const latest = (await fetchBackupList()).items[0];
      const now = countAllCheckins();
      if (latest && latest.records > now) {
        showToast('⚠️ Bản sao lưu ' + latest.savedAt + ' có ' + latest.records + ' lượt điểm danh, trang này chỉ có ' +
          now + '. Bấm "♻️ Khôi phục điểm danh" nếu bạn thấy thiếu.', '#f59e0b');
      }
    } catch (_) { /* server bản cũ: bỏ qua */ }
    scheduleBackup();
  }

  function showRestorePreview(sources, errors) {
    const box = document.getElementById('restorePreview');
    const btn = document.getElementById('btnConfirmRestore');
    pendingRestore = [];
    const html = (errors || []).map(function (e) { return '<div class="import-error-box" style="margin-bottom:8px;">' + esc(e) + '</div>'; });
    // Chạy thử trên bản nháp, để nhiều file cùng một lớp không bị đếm trùng.
    const draft = JSON.parse(JSON.stringify(state.classes));
    // Trang chưa có kết quả nào (trình duyệt bị xóa dữ liệu): chọn sẵn để lấy lại tất cả.
    const autoCheck = countAllCheckins() === 0 ? ' checked' : '';
    sources.forEach(function (item) {
      const src = item.src;
      const code = String(src.classCode || '');
      const cls = draft.find(function (c) { return String(c.classCode).toLowerCase() === code.toLowerCase(); });
      const from = item.label ? ' <span style="color:#64748b;">— ' + esc(item.label) + '</span>' : '';
      if (!cls) {
        const n = countClassCheckins(src);
        if (item.fullClass && n > 0) {
          draft.push(JSON.parse(JSON.stringify(src)));
          pendingRestore.push({ src: src, addClass: true });
          html.push('<label style="display:block; margin-bottom:8px;"><input type="checkbox"' + autoCheck + ' data-restore="' + (pendingRestore.length - 1) + '" /> <strong>' +
            esc(code) + '</strong>: lớp không còn trong phần mềm, thêm lại cả lớp (' + n + ' lượt điểm danh)</label>');
        } else if (!item.fullClass) {
          html.push('<div class="import-error-box" style="margin-bottom:8px;">Chưa có lớp ' + esc(code) + ' trong phần mềm. Hãy nhập danh sách lớp trước.' + from + '</div>');
        }
        return;
      }
      const res = Attendance.restoreMissingAttendance(cls, src, false);
      if (item.fullClass && res.notInClass.length && countClassCheckins(cls) === res.records) {
        // Lớp hiện tại chưa có kết quả nào và khác danh sách SV (ví dụ lớp mẫu trùng mã): lấy cả lớp từ bản sao lưu.
        pendingRestore.push({ src: src, replaceClass: true });
        html.push('<label style="display:block; margin-bottom:8px;"><input type="checkbox"' + autoCheck + ' data-restore="' + (pendingRestore.length - 1) + '" /> <strong>' +
          esc(code) + '</strong>: thay lớp đang trống bằng lớp trong bản sao lưu (' + src.students.length + ' SV, ' +
          countClassCheckins(src) + ' lượt điểm danh)</label>');
        return;
      }
      const warn = [];
      if (res.notInClass.length) warn.push(res.notInClass.length + ' SV không có trong danh sách lớp nên bỏ qua: ' + res.notInClass.join(', '));
      if (res.unmatchedSessions.length) warn.push('Lớp không có buổi: ' + res.unmatchedSessions.join(', '));
      if (src.bonusSkipped && res.records) warn.push('File gộp nhiều buổi nên không tách được điểm cộng');
      const nothing = !res.records && !res.bonus && !res.dobs;
      if (nothing && item.fullClass && !warn.length) return;
      const parts = res.sessions.map(function (s) {
        return esc(s.title + ' (' + s.date + ')') + ': ' + s.records + ' lượt điểm danh' + (s.bonus ? ', ' + s.bonus + ' điểm cộng' : '');
      });
      if (res.dobs) parts.push(res.dobs + ' ngày sinh');
      if (!nothing) pendingRestore.push({ src: src });
      html.push('<label style="display:block; margin-bottom:8px;">' +
        (nothing ? '✓ ' : '<input type="checkbox" checked data-restore="' + (pendingRestore.length - 1) + '" /> ') +
        '<strong>' + esc(code) + '</strong>' + from + '<br/>' +
        (nothing ? 'Không có gì cần khôi phục.' : parts.join('<br/>')) +
        warn.map(function (w) { return '<br/><span style="color:#b45309;">⚠️ ' + esc(w) + '</span>'; }).join('') + '</label>');
    });
    if (!html.length && sources.length) html.push('✓ Không có gì cần khôi phục: phần mềm đang có đủ kết quả của bản này.');
    box.innerHTML = html.join('');
    btn.disabled = pendingRestore.length === 0;
  }

  async function previewRestoreFiles(files) {
    const sources = [];
    const errors = [];
    for (const file of files) {
      try {
        const isCsv = /\.csv$/i.test(file.name);
        const sheets = isCsv
          ? ImportParser.sheetsFromText(await readTextSmart(file), file.name)
          : await ImportParser.sheetsFromXlsxBuffer(await readFileAsArrayBuffer(file));
        const res = Attendance.parseAttendanceExport(sheets);
        if (res.ok) sources.push({ src: res.src, label: file.name });
        else errors.push(file.name + ': ' + res.message);
      } catch (e) {
        errors.push(file.name + ': không đọc được (' + e.message + ')');
      }
    }
    showRestorePreview(sources, errors);
  }

  async function previewRestoreBackup(name) {
    try {
      const resp = await fetch('/api/backup?name=' + encodeURIComponent(name), { cache: 'no-store' });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const data = await resp.json();
      const classes = (Array.isArray(data.classes) ? data.classes : []).map(normalizeClassRecord).filter(Boolean);
      showRestorePreview(classes.map(function (c) { return { src: c, fullClass: true }; }), []);
    } catch (e) {
      showRestorePreview([], ['Không đọc được bản sao lưu (' + e.message + ').']);
    }
  }

  async function openRestoreModal() {
    const select = document.getElementById('restoreBackupSelect');
    const folder = document.getElementById('restoreBackupFolder');
    document.getElementById('restoreFileInput').value = '';
    showRestorePreview([], []);
    select.innerHTML = '<option value="">Đang tải...</option>';
    folder.textContent = '';
    document.getElementById('restoreModal').showModal();
    try {
      const list = await fetchBackupList();
      select.innerHTML = '<option value="">' + (list.items.length ? '— Chọn bản sao lưu —' : 'Chưa có bản sao lưu nào') + '</option>' +
        list.items.map(function (b) {
          return '<option value="' + esc(b.name) + '">' + esc(b.savedAt) + ' • ' + esc(b.records) + ' lượt điểm danh</option>';
        }).join('');
      if (list.folder) folder.textContent = 'Thư mục sao lưu: ' + list.folder;
    } catch (_) {
      select.innerHTML = '<option value="">Không đọc được danh sách sao lưu</option>';
    }
  }

  async function confirmRestore() {
    const picked = Array.from(document.querySelectorAll('#restorePreview [data-restore]'))
      .filter(function (el) { return el.checked; })
      .map(function (el) { return pendingRestore[Number(el.getAttribute('data-restore'))]; });
    if (!picked.length) return;
    let records = 0;
    picked.forEach(function (item) {
      const code = String(item.src.classCode || '').toLowerCase();
      const cls = state.classes.find(function (c) { return String(c.classCode).toLowerCase() === code; });
      if (cls && item.replaceClass) {
        state.classes[state.classes.indexOf(cls)] = item.src;
        if (state.selectedClassId === cls.id) {
          state.selectedClassId = item.src.id;
          state.selectedSessionId = item.src.sessions[0] ? item.src.sessions[0].id : null;
        }
        records += countClassCheckins(item.src);
      } else if (cls) {
        records += Attendance.restoreMissingAttendance(cls, item.src, false).records;
      } else if (item.addClass) {
        state.classes.push(item.src);
        records += countClassCheckins(item.src);
      }
    });
    pendingRestore = [];
    saveState();
    renderAllTeacherUI();
    document.getElementById('restoreModal').close();
    showToast('♻️ Đã khôi phục ' + records + ' lượt điểm danh.');
  }

  function scheduleStateSync(immediate) {
    if (state.isStudentMode || isFileMode()) return;
    if (stateSyncTimer) clearTimeout(stateSyncTimer);
    stateSyncTimer = setTimeout(syncStateToLocalServer, immediate ? 0 : 800);
  }

  let lastVerifyAt = 0;

  /** Kiểm tra server đang thực sự có danh sách lớp nào (dùng để chẩn đoán). */
  async function verifyServerState() {
    lastVerifyAt = Date.now();
    const el = document.getElementById('serverSyncStatus');
    const apply = function (kind, text) {
      if (!el) return;
      el.className = 'server-sync-status ' + kind;
      el.textContent = text;
    };
    if (isFileMode()) {
      apply('bad', '⚠️ Đang mở file trực tiếp — không có server để đồng bộ danh sách lớp.');
      return;
    }
    try {
      const resp = await fetch('/api/state', { cache: 'no-store' });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const data = await resp.json();
      const classes = Array.isArray(data.classes) ? data.classes : [];
      const students = classes.reduce(function (sum, c) {
        return sum + (Array.isArray(c.students) ? c.students.length : 0);
      }, 0);
      const current = getCurrentClass();
      const hasCurrent = current ? classes.some(function (c) { return c.id === current.id; }) : false;
      const time = new Date().toLocaleTimeString('vi-VN', { hour12: false });

      if (classes.length === 0) {
        apply('bad', '🔴 Server chưa có danh sách lớp (0 lớp). Bấm "Đồng bộ lại danh sách lớp" bên dưới.');
      } else if (current && !hasCurrent) {
        apply('bad', '🟠 Server có ' + classes.length + ' lớp nhưng không có lớp "' + current.classCode + '". Bấm "Đồng bộ lại danh sách lớp".');
      } else {
        apply('good', '🟢 Server đang có ' + classes.length + ' lớp / ' + students + ' sinh viên • cập nhật ' + time);
      }
    } catch (_) {
      apply('bad', '🔴 Không đọc được danh sách lớp từ server. Kiểm tra cửa sổ Chay-App-Diem-Danh.bat và địa chỉ trong QR.');
    }
  }

  async function syncStateToLocalServer() {
    if (state.isStudentMode || isFileMode()) return;
    try {
      const resp = await fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPublicState())
      });
      if (resp.ok && Date.now() - lastVerifyAt > 5000) {
        verifyServerState();
      }
    } catch (_) { /* server chưa chạy cũng không sao */ }
  }

  function startServerPolling() {
    if (isFileMode() || state.isStudentMode) return;

    // Định kỳ đẩy lại danh sách lớp: nếu server vừa khởi động lại hoặc điện thoại
    // vào muộn, dữ liệu vẫn có sẵn mà không cần thao tác gì trên máy giảng viên.
    setInterval(function () { scheduleStateSync(true); }, 20000);

    // Theo dõi đường hầm Internet: nếu mạng rớt và server mở địa chỉ mới, mã QR tự đổi theo.
    setInterval(function () { if (!serverInfoTimerId) checkLocalLanServer(); }, 10000);

    setInterval(async function () {
      try {
        const resp = await fetch('/api/checkins-poll', { cache: 'no-store' });
        if (!resp.ok) return;
        const data = await resp.json();
        const items = (data && Array.isArray(data.items)) ? data.items : [];
        if (items.length === 0) return;

        let changed = false;
        items.forEach(function (item) {
          if (!item || !item.mssvRaw) return;

          // Xác thực lại mã QR ngay trên máy giảng viên: chặn token giả hoặc
          // ảnh chụp mã QR quá cũ (quá thời gian điền + thời gian chờ).
          // item.rot là chu kỳ lúc mã được phát hành, giúp đổi chu kỳ giữa buổi
          // không làm hỏng các mã vừa quét; thời gian điền lấy theo cài đặt hiện tại.
          const slotRot = Token.normalizeSettings(
            item.rot !== undefined && item.rot !== null ? item.rot : state.qrRotateSec,
            state.qrFillSec
          ).qrRotateSec;
          const fillNow = Token.normalizeSettings(state.qrRotateSec, state.qrFillSec).qrFillSec;
          const itemSlot = Number(item.slot);
          if (!Number.isFinite(itemSlot) ||
              !Token.isTokenMatch(item.classId, item.sessionId, itemSlot, item.token)) {
            showToast('⚠️ Bỏ qua một lượt gửi có mã QR không hợp lệ.', '#ef4444');
            return;
          }
          if (!state.qrPaused &&
              !Token.isScanFresh(slotRot, itemSlot, Date.now(), Token.scanGraceMs(slotRot) + fillNow * 1000 + 60000)) {
            showToast('⚠️ Bỏ qua một lượt gửi dùng mã QR đã quá cũ.', '#ef4444');
            return;
          }

          const res = recordStudentCheckin({
            classId: item.classId,
            sessionId: item.sessionId,
            mssvRaw: item.mssvRaw,
            fullNameRaw: item.fullNameRaw,
            status: item.status,
            note: item.note || '',
            bonus: item.bonus,
            method: 'QR',
            token: item.token,
            allowUnknown: Boolean(state.allowUnknownCheckin)
          });
          if (res.ok) {
            changed = true;
            playCheckinSound();
            showToast('📲 ' + res.student.fullName + ' (' + res.student.mssv + ') vừa điểm danh' +
              (res.alreadyChecked ? ' — cập nhật lại' : '') + '!');
          } else {
            showToast('⚠️ Không ghi nhận được: ' + res.message, '#ef4444');
          }
        });
        if (changed) renderAllTeacherUI();
      } catch (_) { /* bỏ qua lỗi mạng tạm thời */ }
    }, 1200);
  }

  async function copyText(text) {
    if (!text) return false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) { /* thử cách dưới */ }
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  // ================== KHỞI TẠO SỰ KIỆN & ỨNG DỤNG ==================
  function initEvents() {
    // Lắng nghe đồng bộ giữa các Tab trên cùng trình duyệt
    if (broadcastChannel) {
      broadcastChannel.onmessage = (ev) => {
        if (ev.data && ev.data.type === 'CHECKIN_SUCCESS') {
          loadState();
          state.lastHighlightedMssv = ev.data.student.mssv;
          playCheckinSound();
          showToast(`📲 ${ev.data.student.fullName} (${ev.data.student.mssv}) vừa điểm danh QR!`);
          renderAllTeacherUI();
        }
      };
    }

    window.addEventListener('storage', (ev) => {
      if (ev.key === STORAGE_KEY) {
        loadState();
        renderAllTeacherUI();
      }
    });

    // Bộ lọc Thứ trong tuần
    document.querySelectorAll('#dayFilterPills .day-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#dayFilterPills .day-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.dayFilter = btn.getAttribute('data-day');
        renderSidebarClassList();
      });
    });

    // Nhập file Excel / CSV
    const fileInput = document.getElementById('hiddenExcelInput');
    document.getElementById('btnOpenImportModal').addEventListener('click', () => {
      fileInput.value = '';
      fileInput.click();
    });
    fileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) handleFileUpload(file);
    });

    // Xem trước & xác nhận danh sách nhập từ Excel
    document.getElementById('btnCloseImportPreview').addEventListener('click', closeImportPreview);
    document.getElementById('btnCancelImport').addEventListener('click', closeImportPreview);
    document.getElementById('btnConfirmImport').addEventListener('click', commitImportedClass);

    // Chuyển chế độ xem: Theo buổi vs Ma trận toàn khóa
    document.getElementById('tabViewSession').addEventListener('click', () => {
      state.viewMode = 'session';
      updateViewTabsUI();
      renderSessionsStrip();
      renderStatsAndTable();
    });
    document.getElementById('tabViewMatrix').addEventListener('click', () => {
      state.viewMode = 'matrix';
      updateViewTabsUI();
      renderSessionsStrip();
      renderStatsAndTable();
    });

    // Tìm kiếm & lọc trạng thái
    document.getElementById('searchStudentInput').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderStatsAndTable();
    });
    document.getElementById('filterStatusSelect').addEventListener('change', (e) => {
      state.statusFilter = e.target.value;
      renderStatsAndTable();
    });

    // Thao tác hàng loạt trong buổi
    document.getElementById('btnMarkRemainingAbsent').addEventListener('click', () => {
      const cls = getCurrentClass();
      const session = getCurrentSession(cls);
      if (!cls || !session) return;
      const marked = Attendance.markRemainingAbsent(cls, session.id);
      saveState();
      renderAllTeacherUI();
      showToast(`Đã đánh dấu Vắng (A) cho ${marked} sinh viên chưa điểm danh.`);
    });

    document.getElementById('btnMarkAllPresent').addEventListener('click', () => {
      const cls = getCurrentClass();
      const session = getCurrentSession(cls);
      if (!cls || !session) return;
      const count = Attendance.markAllPresent(cls, session.id);
      saveState();
      renderAllTeacherUI();
      showToast(`Đã đánh dấu Có mặt (P) cho toàn bộ ${count} sinh viên.`);
    });

    document.getElementById('btnClearSessionAttendance').addEventListener('click', () => {
      const cls = getCurrentClass();
      const session = getCurrentSession(cls);
      if (!cls || !session) return;
      Attendance.clearSessionAttendance(cls, session.id);
      saveState();
      renderAllTeacherUI();
      showToast(`Đã xóa dữ liệu điểm danh của ${session.title}.`, '#f59e0b');
    });

    // Mở Modal QR
    document.getElementById('btnLaunchQR').addEventListener('click', openQrModal);
    document.getElementById('btnOpenQrSettings').addEventListener('click', openQrSettings);
    document.getElementById('btnCloseQrModal').addEventListener('click', closeQrModal);
    document.getElementById('qrModal').addEventListener('close', () => {
      if (qrTimerId) { clearInterval(qrTimerId); qrTimerId = null; }
      state.qrPaused = false;
      syncQrSettingsUI();
    });

    document.getElementById('qrBaseUrlInput').addEventListener('input', () => {
      updateQrNetworkWarning();
      lastRenderedSlot = -1;
      if (qrTimerId) updateQrTick();
    });

    document.getElementById('qrBaseUrlInput').addEventListener('change', (ev) => {
      state.qrBaseUrl = (ev.target.value || '').trim().replace(/\/+$/, '');
      ev.target.value = state.qrBaseUrl;
      saveState();
      updateQrNetworkWarning();
      if (qrTimerId) {
        lastRenderedSlot = -1;
        updateQrTick();
      }
      showToast(state.qrBaseUrl
        ? 'Đã lưu địa chỉ máy chủ trong mã QR: ' + state.qrBaseUrl
        : 'Đã xóa địa chỉ máy chủ — mã QR sẽ dùng địa chỉ mặc định.', '#2563eb');
    });

    document.getElementById('qrStatusModeSelect').addEventListener('change', () => {
      lastRenderedSlot = -1;
      if (qrTimerId) updateQrTick();
    });

    // Cài đặt thời gian đổi QR & thời gian SV điền thông tin
    ['qrRotateSecInput', 'qrFillSecInput'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', commitQrSettingsFromInputs);
      // Áp dụng ngay cả khi người dùng chỉ gõ số rồi bấm ra ngoài / đóng bảng.
      el.addEventListener('input', () => {
        if (qrSettingsInputTimer) clearTimeout(qrSettingsInputTimer);
        if (el.value === '' || el.value === '-') return;
        qrSettingsInputTimer = setTimeout(commitQrSettingsFromInputs, 450);
      });
      el.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          if (qrSettingsInputTimer) clearTimeout(qrSettingsInputTimer);
          commitQrSettingsFromInputs();
          el.blur();
        }
      });
    });

    document.querySelectorAll('.qr-preset-row').forEach(row => {
      row.addEventListener('click', (ev) => {
        const btn = ev.target.closest('button[data-val]');
        if (!btn) return;
        setQrSettingValue(row.getAttribute('data-target'), btn.getAttribute('data-val'));
      });
    });

    document.getElementById('btnTogglePauseQr').addEventListener('click', toggleQrPause);

    // Bấm badge "⚙️ Cài đặt thời gian" trên banner để mở thẳng phần chỉnh giây.
    const bannerBadges = document.getElementById('bannerBadges');
    if (bannerBadges) {
      bannerBadges.addEventListener('click', (ev) => {
        if (ev.target.closest('#btnQrSettings')) openQrSettings();
      });
    }

    document.getElementById('btnOpenSettingsFromQr').addEventListener('click', openQrSettings);
    document.getElementById('btnCloseSettings').addEventListener('click', closeQrSettings);
    document.getElementById('btnCloseSettingsDone').addEventListener('click', closeQrSettings);

    document.getElementById('btnForceSync').addEventListener('click', () => {
      scheduleStateSync(true);
      showToast('⏳ Đang đồng bộ lại danh sách lớp lên server...', '#2563eb');
      setTimeout(verifyServerState, 1200);
    });

    // Bấm vào bất kỳ đâu trên thẻ cài đặt (trừ nút) cũng focus vào ô số.
    document.querySelectorAll('.settings-card').forEach(card => {
      card.addEventListener('click', (ev) => {
        if (ev.target.closest('input, button, label')) return;
        const input = card.querySelector('input[type="number"]');
        if (input) {
          input.focus();
          if (typeof input.select === 'function') input.select();
        }
      });
    });

    document.getElementById('qrAllowUnknownInput').addEventListener('change', (ev) => {
      state.allowUnknownCheckin = ev.target.checked;
      saveState();
      syncQrSettingsUI();
      lastRenderedSlot = -1;
      if (qrTimerId) updateQrTick();
      showToast(ev.target.checked
        ? 'Đã cho phép MSSV ngoài danh sách Excel (sẽ tự thêm vào lớp).'
        : 'Chỉ sinh viên có trong danh sách Excel mới điểm danh được.', '#2563eb');
    });

    // Copy link & Mở Tab Sinh viên với mã hiện tại
    document.getElementById('btnCopyStudentLink').addEventListener('click', async () => {
      const url = getQrPreviewUrl();
      if (!url) {
        showToast('Chưa có lớp/buổi học để tạo link.', '#ef4444');
        return;
      }
      const ok = await copyText(url);
      showToast(ok
        ? '📋 Đã sao chép link điểm danh (SV điền trong ' + state.qrFillSec + 's)!'
        : 'Không sao chép được — hãy bôi đen link và nhấn Ctrl+C.', ok ? '#10b981' : '#ef4444');
    });

    document.getElementById('btnOpenStudentTabWithToken').addEventListener('click', () => {
      const url = getQrPreviewUrl();
      if (url) window.open(url, '_blank');
    });

    document.getElementById('btnOpenStudentSimulator').addEventListener('click', () => {
      const cls = getCurrentClass();
      const session = getCurrentSession(cls);
      if (!cls || !session) return;
      const slot = getCurrentSlotIndex();
      const token = computeSlotToken(cls.id, session.id, slot);
      const base = window.location.origin + window.location.pathname;
      const params = new URLSearchParams();
      params.set('mode', 'student');
      params.set('c', cls.id);
      params.set('s', session.id);
      params.set('m', document.getElementById('qrStatusModeSelect')?.value || 'P');
      params.set('rot', String(state.qrRotateSec));
      params.set('fill', String(state.qrFillSec));
      params.set('ts', String(slot));
      params.set('t', token);
      if (state.qrPaused) params.set('p', '1');
      window.open(base + '?' + params.toString(), '_blank');
    });

    // Giả lập nhanh 1 SV quét mã ngay trong Modal QR
    document.getElementById('btnPickRandomStudent').addEventListener('click', () => {
      const cls = getCurrentClass();
      const session = getCurrentSession(cls);
      if (!cls || !session) return;
      const attMap = cls.attendance[session.id] || {};
      const unchecked = cls.students.filter(s => !attMap[s.mssv]);
      const pick = unchecked.length > 0
        ? unchecked[Math.floor(Math.random() * unchecked.length)]
        : cls.students[Math.floor(Math.random() * cls.students.length)];
      if (pick) {
        document.getElementById('simMssvInput').value = pick.mssv;
        document.getElementById('simNameInput').value = pick.fullName;
      }
    });

    document.getElementById('quickSimulateForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const cls = getCurrentClass();
      const session = getCurrentSession(cls);
      const slot = getCurrentSlotIndex();
      const token = computeSlotToken(cls.id, session.id, slot);
      const statusMode = document.getElementById('qrStatusModeSelect').value || 'P';

      const mssv = document.getElementById('simMssvInput').value;
      const name = document.getElementById('simNameInput').value;

      const res = recordStudentCheckin({
        classId: cls.id,
        sessionId: session.id,
        mssvRaw: mssv,
        fullNameRaw: name,
        status: statusMode,
        method: 'QR',
        token,
        allowUnknown: state.allowUnknownCheckin
      });

      if (res.ok) {
        playCheckinSound();
        showToast(`✅ Đã điểm danh QR: ${res.student.fullName} (${res.student.mssv})`);
        document.getElementById('simMssvInput').value = '';
        document.getElementById('simNameInput').value = '';
        renderAllTeacherUI();
      } else {
        showToast(res.message, '#ef4444');
      }
    });

    // Xuất Excel & Reset
    document.getElementById('btnExportExcel').addEventListener('click', exportAttendanceToExcel);
    const tunnelToggle = document.getElementById('tunnelToggleInput');
    if (tunnelToggle) {
      tunnelToggle.addEventListener('change', () => setTunnelEnabled(tunnelToggle.checked));
    }
    document.getElementById('btnDeleteClass').addEventListener('click', () => {
      const cls = getCurrentClass();
      if (cls) deleteClass(cls.id);
    });
    document.getElementById('btnResetDemoData').addEventListener('click', () => {
      const total = countAllCheckins();
      if (confirm('XÓA HẾT ' + state.classes.length + ' lớp và ' + total + ' lượt điểm danh, quay về lớp mẫu?\n\n' +
          'Muốn lấy lại kết quả điểm danh bị mất thì bấm Hủy, rồi dùng nút "♻️ Khôi phục điểm danh".')) {
        const before = { classes: state.classes, classId: state.selectedClassId, sessionId: state.selectedSessionId };
        resetToDefaultClass();
        renderAllTeacherUI();
        showUndoToast('🔄 Đã xóa hết lớp và quay về lớp mẫu.', function () {
          state.classes = before.classes;
          state.selectedClassId = before.classId;
          state.selectedSessionId = before.sessionId;
          saveState();
          renderAllTeacherUI();
          showToast('↩ Đã lấy lại toàn bộ lớp.');
        });
      }
    });

    document.getElementById('btnRestore').addEventListener('click', openRestoreModal);
    document.getElementById('btnCloseRestoreModal').addEventListener('click', () => document.getElementById('restoreModal').close());
    document.getElementById('restoreFileInput').addEventListener('change', (e) => {
      document.getElementById('restoreBackupSelect').value = '';
      previewRestoreFiles(Array.from(e.target.files || []));
    });
    document.getElementById('restoreBackupSelect').addEventListener('change', (e) => {
      document.getElementById('restoreFileInput').value = '';
      if (e.target.value) previewRestoreBackup(e.target.value);
      else showRestorePreview([], []);
    });
    document.getElementById('btnConfirmRestore').addEventListener('click', confirmRestore);

    // Tạo Lớp học phần mới
    const newClassModal = document.getElementById('newClassModal');
    document.getElementById('btnOpenNewClassModal').addEventListener('click', () => newClassModal.showModal());
    document.getElementById('btnCloseNewClassModal').addEventListener('click', () => newClassModal.close());
    document.getElementById('btnCancelNewClass').addEventListener('click', () => newClassModal.close());

    document.getElementById('newClassForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const courseName = document.getElementById('ncCourseName').value.trim();
      const classCode = document.getElementById('ncClassCode').value.trim();
      const dayOfWeek = document.getElementById('ncDayOfWeek').value;
      const periods = document.getElementById('ncPeriods').value.trim();
      const room = document.getElementById('ncRoom').value.trim();
      const rawDate = document.getElementById('ncStartDate').value; // YYYY-MM-DD
      const sessionCount = Number(document.getElementById('ncSessionCount').value) || 10;

      let startD = new Date();
      if (rawDate) {
        const [y, m, d] = rawDate.split('-').map(Number);
        startD = new Date(y, m - 1, d);
      }
      const endD = new Date(startD.getTime() + (sessionCount - 1) * 7 * 86400000);
      const startStr = formatDdMmYyyy(startD);
      const endStr = formatDdMmYyyy(endD);

      const newCls = {
        id: `class_${classCode.replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now().toString(36)}`,
        university: 'TRƯỜNG ĐẠI HỌC KINH TẾ - LUẬT',
        semester: 'HK02',
        academicYear: '2026-2027',
        cohort: 'Khóa 26',
        programType: 'Chính quy',
        courseName,
        classCode,
        startDate: startStr,
        endDate: endStr,
        dayOfWeek,
        periods,
        room,
        rawScheduleLine: `${dayOfWeek}, ${periods}, ${room}`,
        students: [],
        sessions: generateWeeklySessions(startStr, endStr, dayOfWeek, `${dayOfWeek}, ${periods}, ${room}`),
        attendance: {},
        bonus: {}
      };

      state.classes.unshift(newCls);
      state.selectedClassId = newCls.id;
      state.selectedSessionId = newCls.sessions[0].id;
      saveState();
      newClassModal.close();
      renderAllTeacherUI();
      showToast(`Đã tạo lớp học phần "${courseName}"!`);
    });

    // Thêm buổi học mới
    // Giảng viên tự thêm SV ngoài danh sách (không quét được QR / không có trong Excel)
    const addStudentModal = document.getElementById('addStudentModal');
    const addStuError = document.getElementById('addStudentModal') && document.getElementById('addStuError');
    document.getElementById('btnAddStudent').addEventListener('click', () => {
      const cls = getCurrentClass();
      if (!cls) return;
      const session = getCurrentSession(cls);
      document.getElementById('addStudentForm').reset();
      document.getElementById('addStuSessionLabel').textContent = session ? '— ' + session.title + ' (' + session.date + ')' : '';
      addStuError.style.display = 'none';
      addStudentModal.showModal();
      document.getElementById('addStuMssv').focus();
    });
    document.getElementById('btnCloseAddStudentModal').addEventListener('click', () => addStudentModal.close());
    document.getElementById('addStudentForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const cls = getCurrentClass();
      if (!cls) return;
      const session = getCurrentSession(cls);
      const status = document.getElementById('addStuStatus').value;
      const res = Attendance.addStudentToClass(cls, {
        mssv: document.getElementById('addStuMssv').value,
        fullName: document.getElementById('addStuName').value,
        classSv: document.getElementById('addStuClassSv').value,
        sessionId: session ? session.id : null,
        status: status
      });
      if (!res.ok) {
        addStuError.textContent = res.message;
        addStuError.style.display = 'block';
        return;
      }
      state.lastHighlightedMssv = res.student.mssv;
      saveState();
      addStudentModal.close();
      renderAllTeacherUI();
      showToast('➕ Đã thêm ' + res.student.fullName + ' (' + res.student.mssv + ')' +
        (res.record && session ? ' và điểm danh ' + session.title : ''));
    });

    const addSessionModal = document.getElementById('addSessionModal');
    document.getElementById('btnAddSession').addEventListener('click', () => {
      const cls = getCurrentClass();
      if (!cls) return;
      const nextIdx = cls.sessions.length + 1;
      document.getElementById('asTitle').value = `Buổi ${nextIdx}`;
      document.getElementById('asDate').value = formatDdMmYyyy(new Date());
      document.getElementById('asNote').value = `${cls.dayOfWeek}, ${cls.periods}, ${cls.room}`;
      addSessionModal.showModal();
    });
    document.getElementById('btnCloseAddSessionModal').addEventListener('click', () => addSessionModal.close());

    document.getElementById('addSessionForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const cls = getCurrentClass();
      if (!cls) return;
      const nextIdx = cls.sessions.length + 1;
      const newSession = {
        id: `buoi_${nextIdx}_${Date.now().toString(36)}`,
        index: nextIdx,
        title: document.getElementById('asTitle').value.trim() || `Buổi ${nextIdx}`,
        date: document.getElementById('asDate').value.trim(),
        dayOfWeek: cls.dayOfWeek,
        note: document.getElementById('asNote').value.trim()
      };
      cls.sessions.push(newSession);
      state.selectedSessionId = newSession.id;
      saveState();
      addSessionModal.close();
      renderAllTeacherUI();
      showToast(`📅 Đã thêm "${newSession.title}" (${newSession.date})`);
    });

    // Quay lại trang Giảng viên từ Cổng Sinh viên
  }

  function isLocalHostname() {
    const h = window.location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1';
  }

  // Mặc định KHÓA khi không chắc chắn (mạng 4G chậm/lỗi không được làm lộ trang giảng viên).
  async function isTeacherPc() {
    if (/(\.trycloudflare\.com|pinggy[a-z0-9.-]*\.(link|net|io))$/i.test(window.location.hostname)) return false;
    try {
      const resp = await fetch('/api/info', { cache: 'no-store' });
      if (!resp.ok) return isLocalHostname();
      const info = await resp.json();
      if (info && typeof info.isTeacherPc === 'boolean') return info.isTeacherPc;
      return isLocalHostname();
    } catch (_) {
      return isLocalHostname();
    }
  }

  function showTeacherLockedScreen() {
    document.body.innerHTML =
      '<div style="max-width:420px;margin:15vh auto;padding:28px;font-family:system-ui,sans-serif;' +
      'text-align:center;background:#fff;border-radius:16px;box-shadow:0 8px 30px rgba(15,23,42,.12);">' +
      '<div style="font-size:40px;">🔒</div>' +
      '<h2 style="margin:10px 0;color:#0f172a;">Trang giảng viên đã khóa</h2>' +
      '<p style="color:#475569;line-height:1.5;">Trang này chỉ mở được trên máy tính đang chạy phần mềm điểm danh.<br/>' +
      'Sinh viên: hãy quét mã QR trên màn hình của giảng viên để điểm danh.</p></div>';
  }

  // Khởi chạy ứng dụng
  document.addEventListener('DOMContentLoaded', async () => {
    const params = new URLSearchParams(window.location.search);
    state.isStudentMode = params.get('mode') === 'student';

    loadState();
    initEvents();

    if (state.isStudentMode) {
      // Điện thoại sinh viên: lấy danh sách lớp + cấu hình mới nhất từ server LAN.
      await ensureStudentStateFromServer(params.get('c'));
      await initStudentPortalFromUrl(params);
    } else {
      // Trang giảng viên chỉ dùng trên chính máy chạy phần mềm. Điện thoại/máy khác cùng Wi-Fi
      // mở địa chỉ này sẽ bị khóa (server cũng từ chối mọi thao tác giảng viên từ máy khác).
      if (!isFileMode() && !(await isTeacherPc())) {
        showTeacherLockedScreen();
        return;
      }
      if (document.documentElement) document.documentElement.classList.remove('auth-pending');
      renderAllTeacherUI();
      checkLocalLanServer();
      startServerPolling();
      checkBackupOnStart();
    }
  });
})();
