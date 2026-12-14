'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const T = require('../qr-token.js');

// Mã QR đổi mỗi 20 giây, sinh viên có 90 giây để điền.
const ROT = 20;
const FILL = 90;
const CLASS_ID = 'class_TEST';
const SESSION_ID = 'buoi_1';
const T0 = Date.UTC(2026, 11, 16, 7, 30, 0); // đầu một chu kỳ (chia hết cho 20s)

function scan(slot, opts) {
  return T.validateScan(Object.assign({
    classId: CLASS_ID,
    sessionId: SESSION_ID,
    slot: slot,
    token: T.computeToken(CLASS_ID, SESSION_ID, slot),
    rotateSec: ROT,
    fillSec: FILL,
    paused: false
  }, opts));
}

describe('scanGraceMs', () => {
  it('is at least 30 seconds, or one QR cycle when the cycle is longer', () => {
    assert.equal(T.scanGraceMs(5), 30000);
    assert.equal(T.scanGraceMs(20), 30000);
    assert.equal(T.scanGraceMs(60), 60000);
  });
});

describe('validateScan on a slow network', () => {
  const slot = T.slotIndex(ROT, T0);

  it('accepts a page that finishes loading 29s after the QR changed', () => {
    const slotEnd = T.slotWindow(ROT, slot).endMs;
    assert.equal(scan(slot, { nowMs: slotEnd + 29000 }).ok, true);
  });

  it('still rejects an old photo of the QR (well past the grace period)', () => {
    const slotEnd = T.slotWindow(ROT, slot).endMs;
    const res = scan(slot, { nowMs: slotEnd + 31000 });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'STALE');
  });
});

describe('validateScan with a phone clock that is off', () => {
  const slot = T.slotIndex(ROT, T0);
  const serverNow = T0 + 3000; // quét 3 giây sau khi mã hiện lên (theo giờ máy giảng viên)

  it('accepts the scan when checked against server time, even if the phone is 2 minutes slow', () => {
    const phoneNow = serverNow - 120000;
    // Trước đây trang SV dùng giờ điện thoại: bị từ chối.
    assert.equal(scan(slot, { nowMs: phoneNow }).ok, false);
    // Giờ trang SV dùng giờ server.
    const res = scan(slot, { nowMs: serverNow, localNowMs: phoneNow });
    assert.equal(res.ok, true);
    // Hạn chót đếm ngược tính theo đồng hồ điện thoại để so với Date.now() trên máy đó.
    assert.equal(res.expiresAt, phoneNow + FILL * 1000);
  });

  it('accepts the scan when the phone is 2 minutes fast', () => {
    const phoneNow = serverNow + 120000;
    assert.equal(scan(slot, { nowMs: phoneNow }).ok, false);
    const res = scan(slot, { nowMs: serverNow, localNowMs: phoneNow });
    assert.equal(res.ok, true);
    assert.equal(res.expiresAt, phoneNow + FILL * 1000);
  });

  it('gives the full fill time no matter how many times the QR changes afterwards', () => {
    const res = scan(slot, { nowMs: serverNow, localNowMs: serverNow });
    assert.equal(res.expiresAt - serverNow, FILL * 1000);
    // Sau đó mã đổi 4 lần (80 giây) — hạn chót của SV không đổi.
    assert.ok(res.expiresAt > serverNow + 4 * ROT * 1000);
  });
});
