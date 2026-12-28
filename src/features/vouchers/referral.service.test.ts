import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { VoucherTrigger, type Prisma } from '@prisma/client';
import { AppError } from '../../errors/appError';
import { applyReferral } from './referral.service';

/** Transaksi palsu: satu pemilik kode "ABC123". */
function fakeTx({ linked = 1 } = {}) {
  const log = { lookups: [] as unknown[], links: [] as unknown[], created: [] as Prisma.UserVoucherCreateManyInput[] };
  const tx = {
    user: {
      findFirst: async ({ where }: { where: { referralCode: string } }) => {
        log.lookups.push(where);
        return where.referralCode === 'ABC123' ? { id: 'referrer' } : null;
      },
      updateMany: async (args: unknown) => (log.links.push(args), { count: linked }),
    },
    voucher: {
      findMany: async () => [
        { id: 'v-ref', storeId: null, trigger: VoucherTrigger.REFERRAL, validDays: 30, expiresAt: null },
      ],
    },
    userVoucher: {
      createMany: async ({ data }: { data: Prisma.UserVoucherCreateManyInput[] }) => {
        log.created.push(...data);
        return { count: data.length };
      },
    },
  };
  return { tx: tx as unknown as Prisma.TransactionClient, log };
}

describe('applyReferral', () => {
  it('kode valid (spasi dan huruf kecil) → user tertaut dan voucher terbit untuk user baru', async () => {
    const { tx, log } = fakeTx();
    assert.equal(await applyReferral(tx, { userId: 'new', referralCode: ' abc123 ' }), 1);
    assert.deepEqual(log.lookups[0], { referralCode: 'ABC123', deletedAt: null, id: { not: 'new' } });
    assert.deepEqual(log.links[0], { where: { id: 'new', referredById: null }, data: { referredById: 'referrer' } });
    assert.equal(log.created[0].userId, 'new');
  });

  it('kode kosong → dilewati tanpa query', async () => {
    const { tx, log } = fakeTx();
    for (const referralCode of [undefined, null, '', '   ']) {
      assert.equal(await applyReferral(tx, { userId: 'new', referralCode }), 0);
    }
    assert.equal(log.lookups.length, 0);
  });

  it('kode tidak dikenal → 400 details.referralCode', async () => {
    const { tx, log } = fakeTx();
    await assert.rejects(applyReferral(tx, { userId: 'new', referralCode: 'SALAH' }), (err) => {
      assert.ok(err instanceof AppError && err.status === 400);
      assert.ok('referralCode' in (err.details as object));
      return true;
    });
    assert.equal(log.created.length, 0);
  });

  it('user sudah pernah memakai referral → 409, tanpa voucher', async () => {
    const { tx, log } = fakeTx({ linked: 0 });
    await assert.rejects(
      applyReferral(tx, { userId: 'new', referralCode: 'ABC123' }),
      (err) => err instanceof AppError && err.status === 409,
    );
    assert.equal(log.created.length, 0);
  });
});
