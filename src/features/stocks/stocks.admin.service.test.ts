import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { JournalType, Role } from '@prisma/client';
import { AppError } from '../../errors/appError';
import { pickStoreId, planStockChange } from './stocks.admin.service';
import {
  STOCK_ADJUST_MAX,
  adjustStockSchema,
  clearStockSchema,
  createStockSchema,
  inventoryQuerySchema,
  setStockSchema,
  storeScopeQuerySchema,
} from './stocks.schema';

const STORE_OWN = '01900000-0000-7000-8000-00000000000a';
const STORE_OTHER = '01900000-0000-7000-8000-00000000000b';
const PRODUCT = '01900000-0000-7000-8000-000000000001';

const superAdmin = { role: Role.SUPER_ADMIN, storeId: null };
const storeAdmin = { role: Role.STORE_ADMIN, storeId: STORE_OWN };

function assertForbidden(fn: () => unknown) {
  assert.throws(fn, (err) => err instanceof AppError && err.status === 403);
}

describe('pickStoreId', () => {
  it('super admin wajib memilih toko → 400 di field storeId', () => {
    assert.throws(
      () => pickStoreId(superAdmin),
      (err) =>
        err instanceof AppError && err.status === 400 && 'storeId' in (err.details as Record<string, unknown>),
    );
  });

  it('super admin boleh memilih toko mana pun', () => {
    assert.equal(pickStoreId(superAdmin, STORE_OTHER), STORE_OTHER);
  });

  it('store admin tanpa pilihan → tokonya sendiri', () => {
    assert.equal(pickStoreId(storeAdmin), STORE_OWN);
  });

  it('store admin memilih tokonya sendiri → boleh', () => {
    assert.equal(pickStoreId(storeAdmin, STORE_OWN), STORE_OWN);
  });

  it('store admin memilih toko lain → 403', () => {
    assertForbidden(() => pickStoreId(storeAdmin, STORE_OTHER));
  });

  it('store admin yang belum punya toko → 403', () => {
    assertForbidden(() => pickStoreId({ role: Role.STORE_ADMIN, storeId: null }));
  });
});

describe('adjustStockSchema', () => {
  const base = { storeId: STORE_OWN, productId: PRODUCT };

  function fieldErrors(input: Record<string, unknown>) {
    const result = adjustStockSchema.safeParse({ ...base, ...input });
    assert.equal(result.success, false, 'seharusnya ditolak');
    return result.error!.issues.map((i) => i.path.join('.'));
  }

  it('IN RESTOCK tanpa catatan diterima, quantity string di-coerce', () => {
    const result = adjustStockSchema.parse({ ...base, type: 'IN', reason: 'RESTOCK', quantity: '5' });
    assert.equal(result.quantity, 5);
    assert.equal(result.note, undefined);
  });

  it('OUT ADJUSTMENT dengan catatan diterima, catatan di-trim', () => {
    const result = adjustStockSchema.parse({ ...base, type: 'OUT', reason: 'ADJUSTMENT', quantity: 2, note: '  rusak  ' });
    assert.equal(result.note, 'rusak');
  });

  it('ADJUSTMENT tanpa catatan ditolak di field note', () => {
    assert.deepEqual(fieldErrors({ type: 'IN', reason: 'ADJUSTMENT', quantity: 1 }), ['note']);
  });

  it('catatan berisi spasi saja dianggap kosong', () => {
    assert.deepEqual(fieldErrors({ type: 'OUT', reason: 'ADJUSTMENT', quantity: 1, note: '   ' }), ['note']);
  });

  it('OUT RESTOCK ditolak di field reason', () => {
    assert.deepEqual(fieldErrors({ type: 'OUT', reason: 'RESTOCK', quantity: 1 }), ['reason']);
  });

  it('alasan sistem (ORDER) tidak bisa dipilih manual', () => {
    assert.ok(fieldErrors({ type: 'OUT', reason: 'ORDER', quantity: 1 }).includes('reason'));
  });

  for (const quantity of [0, 1.5, -3, STOCK_ADJUST_MAX + 1, 'abc']) {
    it(`quantity ${quantity} ditolak`, () => {
      assert.ok(fieldErrors({ type: 'IN', reason: 'RESTOCK', quantity }).includes('quantity'));
    });
  }

  it('productId wajib uuid', () => {
    assert.ok(fieldErrors({ productId: 'bukan-uuid', type: 'IN', reason: 'RESTOCK', quantity: 1 }).includes('productId'));
  });
});

describe('inventoryQuerySchema', () => {
  it('storeId, search, dan stock kosong dianggap tidak diisi', () => {
    const result = inventoryQuerySchema.parse({ storeId: '', search: '  ', stock: '' });
    assert.equal(result.storeId, undefined);
    assert.equal(result.search, undefined);
    assert.equal(result.stock, undefined);
    assert.equal(result.page, 1);
  });

  it('filter stok yang tidak dikenal ditolak', () => {
    assert.equal(inventoryQuerySchema.safeParse({ stock: 'banyak' }).success, false);
  });

  it('storeId bukan uuid ditolak', () => {
    assert.equal(inventoryQuerySchema.safeParse({ storeId: '123' }).success, false);
  });
});

describe('planStockChange', () => {
  const cases: Array<[number, number, ReturnType<typeof planStockChange>]> = [
    [10, 15, { type: JournalType.IN, quantity: 5 }],
    [10, 3, { type: JournalType.OUT, quantity: 7 }],
    [5, 0, { type: JournalType.OUT, quantity: 5 }],
    [0, 8, { type: JournalType.IN, quantity: 8 }],
    [10, 10, null],
    [0, 0, null],
  ];
  for (const [current, target, expected] of cases) {
    it(`${current} → ${target}`, () => {
      assert.deepEqual(planStockChange(current, target), expected);
    });
  }
});

describe('schema CRUD stok', () => {
  const paths = (result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
    result.error?.issues.map((i) => i.path.join('.')) ?? [];

  it('create: jumlah "0" diterima dan di-coerce', () => {
    const result = createStockSchema.parse({ productId: PRODUCT, quantity: '0' });
    assert.equal(result.quantity, 0);
    assert.equal(result.note, undefined);
  });

  for (const quantity of [-1, 1.5, STOCK_ADJUST_MAX + 1, 'abc']) {
    it(`create: jumlah ${quantity} ditolak`, () => {
      assert.ok(paths(createStockSchema.safeParse({ productId: PRODUCT, quantity })).includes('quantity'));
    });
  }

  it('create: productId wajib uuid', () => {
    assert.ok(paths(createStockSchema.safeParse({ productId: 'x', quantity: 1 })).includes('productId'));
  });

  it('set: catatan wajib', () => {
    assert.deepEqual(paths(setStockSchema.safeParse({ quantity: 3 })), ['note']);
    assert.deepEqual(paths(setStockSchema.safeParse({ quantity: 3, note: '   ' })), ['note']);
  });

  it('set: jumlah 0 diterima', () => {
    assert.equal(setStockSchema.parse({ quantity: 0, note: 'opname' }).quantity, 0);
  });

  it('clear: body kosong → catatan undefined (pakai default)', () => {
    assert.equal(clearStockSchema.parse({}).note, undefined);
  });

  it('query storeId kosong dianggap tidak diisi', () => {
    assert.equal(storeScopeQuerySchema.parse({ storeId: '' }).storeId, undefined);
  });
});
