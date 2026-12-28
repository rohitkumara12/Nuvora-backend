import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveExpiry, unusableReason, userVoucherStatus, userVoucherStatusWhere } from './voucher-usability';

const NOW = new Date('2026-12-28T05:00:00.000Z');
const at = (ms: number) => new Date(NOW.getTime() + ms);
const STORE = 'store-a';

function make(overrides: { usedAt?: Date | null; expiresAt?: Date } = {}, voucher = {}) {
  return {
    usedAt: null,
    expiresAt: at(1000),
    ...overrides,
    voucher: { isActive: true, deletedAt: null, expiresAt: null, storeId: null, ...voucher },
  };
}

describe('userVoucherStatus', () => {
  it('belum dipakai, belum kedaluwarsa, aktif → available', () => {
    assert.equal(userVoucherStatus(make(), NOW), 'available');
  });

  it('terpakai menang atas kedaluwarsa', () => {
    assert.equal(userVoucherStatus(make({ usedAt: at(-5000), expiresAt: at(-1000) }), NOW), 'used');
  });

  it('batas: tepat sekarang = expired, 1 ms setelahnya = available', () => {
    assert.equal(userVoucherStatus(make({ expiresAt: NOW }), NOW), 'expired');
    assert.equal(userVoucherStatus(make({ expiresAt: at(1) }), NOW), 'available');
  });

  it('template dimajukan admin ke masa lalu → expired', () => {
    const uv = make({}, { expiresAt: at(-1) });
    assert.equal(userVoucherStatus(uv, NOW), 'expired');
    assert.deepEqual(effectiveExpiry(uv), at(-1));
  });

  it('template lebih lama dari milik user → tetap memakai milik user', () => {
    assert.deepEqual(effectiveExpiry(make({}, { expiresAt: at(9000) })), at(1000));
  });

  it('template nonaktif atau dihapus → inactive', () => {
    assert.equal(userVoucherStatus(make({}, { isActive: false }), NOW), 'inactive');
    assert.equal(userVoucherStatus(make({}, { deletedAt: at(-1) }), NOW), 'inactive');
  });
});

describe('unusableReason', () => {
  it('voucher global dan voucher toko ini bisa dipakai', () => {
    assert.equal(unusableReason(make(), STORE, NOW), null);
    assert.equal(unusableReason(make({}, { storeId: STORE }), STORE, NOW), null);
  });

  it('memberi alasan yang spesifik', () => {
    assert.match(unusableReason(make({ expiresAt: NOW }), STORE, NOW)!, /kedaluwarsa/);
    assert.match(unusableReason(make({ usedAt: at(-1) }), STORE, NOW)!, /sudah dipakai/);
    assert.match(unusableReason(make({}, { isActive: false }), STORE, NOW)!, /tidak aktif/);
    assert.match(unusableReason(make({}, { storeId: 'store-b' }), STORE, NOW)!, /toko ini/);
  });
});

describe('userVoucherStatusWhere', () => {
  it('batas kedaluwarsa sama dengan userVoucherStatus (lte = expired, gt = available)', () => {
    assert.deepEqual(userVoucherStatusWhere('expired', NOW), {
      usedAt: null,
      OR: [{ expiresAt: { lte: NOW } }, { voucher: { expiresAt: { lte: NOW } } }],
    });
    const available = userVoucherStatusWhere('available', NOW);
    assert.equal(available.usedAt, null);
    assert.deepEqual(available.expiresAt, { gt: NOW });
  });

  it('used hanya melihat usedAt', () => {
    assert.deepEqual(userVoucherStatusWhere('used', NOW), { usedAt: { not: null } });
  });
});
