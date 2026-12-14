/**
 * UEL SmartAttend - Bộ tính mã QR động & cấu hình thời gian dùng chung.
 *
 * File này chứa toàn bộ quy tắc sinh mã QR theo chu kỳ, kiểm tra mã còn hiệu lực
 * và thời gian sinh viên được phép điền Họ tên + MSSV. Cả trang giảng viên và
 * trang sinh viên đều dùng chung module này để không lệch nhau khi đổi chu kỳ.
 *
 * Có thể nạp bằng <script> (window.UELToken) hoặc require() trong Node để test.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.UELToken = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SETTINGS = {
    rotateMin: 2,
    rotateMax: 600,
    rotateDefault: 5,
    fillMin: 5,
    fillMax: 900,
    fillDefault: 45,
    // Thời gian ân hạn tối thiểu để điện thoại mở xong trang sau khi mã đổi
    // (mạng trường/4G chậm). Thực tế dùng max(giá trị này, 1 chu kỳ QR).
    scanGraceMs: 30000,
    // Cho phép đồng hồ lệch về phía "tương lai" (điện thoại/server chạy chậm hơn).
    clockSkewMs: 5000
  };

  function clampInt(value, min, max, fallback) {
    if (value === null || value === undefined || value === '') return fallback;
    var n = Number(value);
    if (!isFinite(n)) return fallback;
    n = Math.round(n);
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  /** Chuẩn hoá 2 thông số người dùng nhập (giây) về khoảng hợp lệ. */
  function normalizeSettings(rotateSec, fillSec) {
    return {
      qrRotateSec: clampInt(rotateSec, SETTINGS.rotateMin, SETTINGS.rotateMax, SETTINGS.rotateDefault),
      qrFillSec: clampInt(fillSec, SETTINGS.fillMin, SETTINGS.fillMax, SETTINGS.fillDefault)
    };
  }

  function intervalMs(rotateSec) {
    return clampInt(rotateSec, SETTINGS.rotateMin, SETTINGS.rotateMax, SETTINGS.rotateDefault) * 1000;
  }

  /** Chỉ số ô thời gian hiện tại (mỗi ô dài rotateSec giây, tính từ epoch). */
  function slotIndex(rotateSec, nowMs) {
    var now = (nowMs === undefined || nowMs === null) ? Date.now() : Number(nowMs);
    return Math.floor(now / intervalMs(rotateSec));
  }

  function slotWindow(rotateSec, slot) {
    var ms = intervalMs(rotateSec);
    var s = Number(slot);
    return { startMs: s * ms, endMs: (s + 1) * ms, intervalMs: ms };
  }

  /**
   * Mã QR của một ô thời gian. Thuật toán hash 64-bit không cần thư viện,
   * cho kết quả 6 ký tự dễ đọc (bỏ các ký tự dễ nhầm như 0/O, 1/I).
   */
  function computeToken(classId, sessionId, slot) {
    var raw = 'UEL_QR_' + String(classId) + '_' + String(sessionId) + '_' + String(slot) + '_SECRET2026';
    var h1 = 0xdeadbeef ^ raw.length;
    var h2 = 0x41c6ce57 ^ raw.length;
    for (var i = 0; i < raw.length; i++) {
      var ch = raw.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    var num = 4294967296 * (2097151 & h2) + (h1 >>> 0);
    var chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    var code = '';
    var temp = num;
    for (var k = 0; k < 6; k++) {
      code += chars[temp % chars.length];
      temp = Math.floor(temp / chars.length);
    }
    return code;
  }

  function normalizeToken(token) {
    return String(token || '').trim().toUpperCase();
  }

  /** Mã quét lên có đúng là mã của lớp/buổi/ô thời gian đó không? */
  function isTokenMatch(classId, sessionId, slot, scannedToken) {
    var candidate = normalizeToken(scannedToken);
    if (!candidate) return false;
    return candidate === computeToken(classId, sessionId, slot);
  }

  /** Thời gian chờ tải trang sau khi mã hết chu kỳ: ít nhất 30 giây hoặc 1 chu kỳ QR. */
  function scanGraceMs(rotateSec) {
    return Math.max(SETTINGS.scanGraceMs, intervalMs(rotateSec));
  }

  /**
   * Mã vừa quét còn "tươi" không? Cho phép trễ tối đa scanGraceMs sau khi ô
   * thời gian kết thúc (điện thoại tải trang, bấm cho phép camera...).
   */
  function isScanFresh(rotateSec, slot, nowMs, graceMs) {
    var now = (nowMs === undefined || nowMs === null) ? Date.now() : Number(nowMs);
    var grace = (graceMs === undefined || graceMs === null) ? scanGraceMs(rotateSec) : Number(graceMs);
    var win = slotWindow(rotateSec, slot);
    return now >= (win.startMs - SETTINGS.clockSkewMs) && now <= (win.endMs + grace);
  }

  /**
   * Kiểm tra toàn bộ một lượt quét và trả về hạn chót điền thông tin.
   * @param {Object} opts { classId, sessionId, slot, token, rotateSec, fillSec, paused, nowMs, localNowMs }
   *   nowMs: giờ dùng để so với mã QR — nên là giờ của server (máy giảng viên).
   *   localNowMs: giờ của chính thiết bị, dùng tính hạn chót đếm ngược (mặc định = nowMs).
   */
  function validateScan(opts) {
    var o = opts || {};
    var cfg = normalizeSettings(o.rotateSec, o.fillSec);
    var now = (o.nowMs === undefined || o.nowMs === null) ? Date.now() : Number(o.nowMs);

    if (!o.token) {
      return { ok: false, code: 'NO_TOKEN', message: 'Trang này không có mã QR. Vui lòng quét mã QR trên màn hình giảng viên.' };
    }
    if (!isTokenMatch(o.classId, o.sessionId, o.slot, o.token)) {
      return { ok: false, code: 'BAD_TOKEN', message: 'Mã QR không đúng với lớp hoặc buổi học này. Vui lòng quét lại mã trên màn hình giảng viên.' };
    }
    // Chế độ tạm dừng: mã được giữ nguyên nên không giới hạn tuổi mã.
    if (!o.paused && !isScanFresh(cfg.qrRotateSec, o.slot, now)) {
      return { ok: false, code: 'STALE', message: 'Mã QR đã hết hiệu lực (mã đổi sau mỗi ' + cfg.qrRotateSec + ' giây). Vui lòng quét lại mã mới.' };
    }
    return {
      ok: true,
      code: 'OK',
      qrRotateSec: cfg.qrRotateSec,
      qrFillSec: cfg.qrFillSec,
      expiresAt: ((o.localNowMs === undefined || o.localNowMs === null) ? now : Number(o.localNowMs)) + cfg.qrFillSec * 1000,
      fillMs: cfg.qrFillSec * 1000
    };
  }

  /** Mô tả ngắn để hiển thị trong giao diện. */
  function describeSettings(rotateSec, fillSec) {
    var cfg = normalizeSettings(rotateSec, fillSec);
    return {
      rotateText: 'Mã QR đổi mỗi ' + cfg.qrRotateSec + ' giây',
      fillText: 'Sinh viên có ' + cfg.qrFillSec + ' giây để điền Họ tên & MSSV sau khi quét',
      shortText: 'QR ' + cfg.qrRotateSec + 's • Điền ' + cfg.qrFillSec + 's'
    };
  }

  return {
    SETTINGS: SETTINGS,
    clampInt: clampInt,
    normalizeSettings: normalizeSettings,
    intervalMs: intervalMs,
    slotIndex: slotIndex,
    slotWindow: slotWindow,
    computeToken: computeToken,
    normalizeToken: normalizeToken,
    isTokenMatch: isTokenMatch,
    scanGraceMs: scanGraceMs,
    isScanFresh: isScanFresh,
    validateScan: validateScan,
    describeSettings: describeSettings
  };
});
