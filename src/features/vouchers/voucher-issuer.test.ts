import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { VoucherTrigger, type Prisma } from '@prisma/client';
import { SEED_VOUCHERS } from '../../../prisma/seed-data/vouchers';
import { isTriggered, issueOrderVouchers, issueVouchers, type VoucherTemplate } from './voucher-issuer';
import { createVoucherSchema } from './vouchers.schema';

const NOW = new Date('2026-12-28T05:00:00.000Z');
const DAY = 86_400_000;
const ORDER = { id: 'order-1', userId: 'user-1', storeId: 'store-a', subtotal: 120_000, discountTotal: 20_000 };

const template = (overrides: Partial<VoucherTemplate> = {}): VoucherTemplate => ({
  id: 'v-min',
  storeId: null,
  trigger: VoucherTrigger.MIN_PURCHASE_REWARD,
  triggerMinPurchase: 100_000,
  triggerOrderCount: null,
  validDays: 30,
  expiresAt: null,
  ...overrides,
});
const everyThird = (overrides: Partial<VoucherTemplate> = {}) =>
  template({
    id: 'v-count',
    trigger: VoucherTrigger.ORDER_COUNT_REWARD,
    triggerMinPurchase: null,
    triggerOrderCount: 3,
    ...overrides,
  });
const progress = (overrides = {}) => ({ spend: 0, completedAll: 0, completedInStore: 0, ...overrides });

/** Transaksi palsu: mencatat urutan panggilan, tanpa database. */
function fakeTx(options: { templates: VoucherTemplate[]; completed?: number; inStore?: number; issued?: string[] }) {
  const calls: string[] = [];
  const created: Prisma.UserVoucherCreateManyInput[] = [];
  const tx = {
    $executeRaw: async () => calls.push('lock'),
    voucher: { findMany: async () => (calls.push('templates'), options.templates) },
    order: {
      count: async ({ where }: { where: { storeId?: string } }) => {
        calls.push('count');
        return (where.storeId ? options.inStore : options.completed) ?? 0;
      },
    },
    userVoucher: {
      findMany: async () => (options.issued ?? []).map((voucherId) => ({ voucherId })),
      createMany: async ({ data }: { data: Prisma.UserVoucherCreateManyInput[] }) => {
        created.push(...data);
        return { count: data.length };
      },
    },
  };
  return { tx: tx as unknown as Prisma.TransactionClient, calls, created };
}

describe('isTriggered', () => {
  it('minimal belanja: tepat di batas terbit, kurang Rp1 tidak', () => {
    assert.equal(isTriggered(template(), progress({ spend: 100_000 })), true);
    assert.equal(isTriggered(template(), progress({ spend: 99_999 })), false);
  });

  it('jumlah transaksi: hanya di kelipatan N', () => {
    const hits = [0, 1, 2, 3, 4, 5, 6].filter((n) => isTriggered(everyThird(), progress({ completedAll: n })));
    assert.deepEqual(hits, [3, 6]);
  });

  it('template toko menghitung pesanan di toko itu saja', () => {
    const own = everyThird({ storeId: 'store-a' });
    assert.equal(isTriggered(own, progress({ completedAll: 3, completedInStore: 2 })), false);
    assert.equal(isTriggered(own, progress({ completedAll: 5, completedInStore: 3 })), true);
  });

  it('pemicu lain atau syarat kosong tidak pernah terbit dari pesanan', () => {
    const all = progress({ spend: 1_000_000, completedAll: 3 });
    assert.equal(isTriggered(template({ trigger: VoucherTrigger.REFERRAL }), all), false);
    assert.equal(isTriggered(template({ triggerMinPurchase: null }), all), false);
    assert.equal(isTriggered(everyThird({ triggerOrderCount: null }), all), false);
  });
});

describe('issueOrderVouchers', () => {
  it('dua template cocok → dua voucher dengan kode berbeda dan sourceOrderId', async () => {
    const { tx, created, calls } = fakeTx({ templates: [template(), everyThird()], completed: 3, inStore: 1 });
    assert.equal(await issueOrderVouchers(tx, ORDER, NOW), 2);
    assert.deepEqual(created.map((v) => v.voucherId), ['v-min', 'v-count']);
    assert.ok(created.every((v) => v.sourceOrderId === ORDER.id && v.userId === ORDER.userId));
    assert.notEqual(created[0].code, created[1].code);
    assert.match(created[0].code, /^NV-[0-9A-F]{12}$/);
    assert.deepEqual(created[0].expiresAt, new Date(NOW.getTime() + 30 * DAY));
    assert.equal(calls[0], 'lock', 'lock harus diambil sebelum menghitung pesanan');
  });

  it('nilai belanja memakai subtotal setelah diskon', async () => {
    const { tx, created } = fakeTx({ templates: [template()] });
    assert.equal(await issueOrderVouchers(tx, { ...ORDER, discountTotal: 20_001 }, NOW), 0);
    assert.equal(created.length, 0);
  });

  it('sudah terbit untuk pesanan ini → tidak terbit lagi', async () => {
    const { tx, created } = fakeTx({ templates: [template()], issued: ['v-min'] });
    assert.equal(await issueOrderVouchers(tx, ORDER, NOW), 0);
    assert.equal(created.length, 0);
  });

  it('tanpa template aktif → 0, tidak menghitung pesanan', async () => {
    const { tx, calls } = fakeTx({ templates: [] });
    assert.equal(await issueOrderVouchers(tx, ORDER, NOW), 0);
    assert.equal(calls.includes('count'), false);
  });
});

describe('issueVouchers', () => {
  it('template berakhir lebih dulu dari validDays → kedaluwarsa mengikuti template', async () => {
    const expiresAt = new Date(NOW.getTime() + DAY);
    const { tx, created } = fakeTx({ templates: [] });
    await issueVouchers(tx, { userId: 'user-1', templates: [template({ expiresAt })], now: NOW });
    assert.deepEqual(created[0].expiresAt, expiresAt);
    assert.equal(created[0].sourceOrderId, null);
  });
});

describe('SEED_VOUCHERS', () => {
  it('semua template lolos validasi admin', () => {
    for (const voucher of SEED_VOUCHERS) assert.equal(createVoucherSchema.safeParse(voucher).success, true, voucher.name);
  });
});
