import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { OrderStatus, VoucherTrigger, type Prisma } from '@prisma/client';
import { AppError } from '../../errors/appError';
import { changeOrderStatus } from './order.service';

/** Transaksi palsu: mencatat perubahan, tanpa database. */
function fakeTx({ updated = 1 } = {}) {
  const log = { updates: [] as any[], histories: [] as any[], vouchers: [] as any[] };
  const tx = {
    $executeRaw: async () => 1,
    order: {
      updateMany: async (args: any) => (log.updates.push(args), { count: updated }),
      findUniqueOrThrow: async () => ({
        id: 'order-1', userId: 'user-1', storeId: 'store-a', subtotal: 150_000, discountTotal: 0,
      }),
      count: async () => 1,
    },
    orderStatusHistory: { create: async ({ data }: any) => log.histories.push(data) },
    voucher: {
      findMany: async () => [
        {
          id: 'v-min', storeId: null, trigger: VoucherTrigger.MIN_PURCHASE_REWARD,
          triggerMinPurchase: 100_000, triggerOrderCount: null, validDays: 30, expiresAt: null,
        },
      ],
    },
    userVoucher: {
      findMany: async () => [],
      createMany: async ({ data }: any) => (log.vouchers.push(...data), { count: data.length }),
    },
  };
  return { tx: tx as unknown as Prisma.TransactionClient, log };
}

const change = (status: OrderStatus, nextStatus: OrderStatus, changedById: string | null = 'admin-1') => ({
  order: { id: 'order-1', status },
  nextStatus,
  changedById,
});

describe('changeOrderStatus', () => {
  it('SHIPPED → CONFIRMED: confirmedAt terisi, riwayat tercatat, voucher terbit', async () => {
    const { tx, log } = fakeTx();
    await changeOrderStatus(tx, change(OrderStatus.SHIPPED, OrderStatus.CONFIRMED));
    assert.deepEqual(log.updates[0].where, { id: 'order-1', status: OrderStatus.SHIPPED });
    assert.ok(log.updates[0].data.confirmedAt instanceof Date);
    assert.equal(log.histories[0].toStatus, OrderStatus.CONFIRMED);
    assert.equal(log.vouchers[0].sourceOrderId, 'order-1');
  });

  it('konfirmasi otomatis: changedById null', async () => {
    const { tx, log } = fakeTx();
    await changeOrderStatus(tx, change(OrderStatus.SHIPPED, OrderStatus.CONFIRMED, null));
    assert.equal(log.histories[0].changedById, null);
  });

  it('status lain: tanpa confirmedAt dan tanpa voucher', async () => {
    const { tx, log } = fakeTx();
    await changeOrderStatus(tx, change(OrderStatus.PROCESSING, OrderStatus.SHIPPED));
    assert.deepEqual(log.updates[0].data, { status: OrderStatus.SHIPPED });
    assert.equal(log.vouchers.length, 0);
  });

  it('status sudah diubah request lain → 409, tanpa riwayat dan voucher', async () => {
    const { tx, log } = fakeTx({ updated: 0 });
    await assert.rejects(
      changeOrderStatus(tx, change(OrderStatus.SHIPPED, OrderStatus.CONFIRMED)),
      (err) => err instanceof AppError && err.status === 409,
    );
    assert.equal(log.histories.length + log.vouchers.length, 0);
  });

  it('alur tidak valid → 400 tanpa menulis apa pun', async () => {
    const { tx, log } = fakeTx();
    await assert.rejects(
      changeOrderStatus(tx, change(OrderStatus.WAITING_PAYMENT, OrderStatus.CONFIRMED)),
      (err) => err instanceof AppError && err.status === 400,
    );
    assert.equal(log.updates.length, 0);
  });
});
