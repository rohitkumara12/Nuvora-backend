import { ValueType, VoucherScope, VoucherTrigger } from '@prisma/client';

/** Template voucher otomatis untuk semua toko. Satu per pemicu; bisa diubah di /admin/vouchers. */
export const SEED_VOUCHERS = [
  {
    name: 'Voucher Belanja Berikutnya',
    description: 'Hadiah untuk transaksi minimal Rp100.000. Berlaku untuk belanja berikutnya.',
    scope: VoucherScope.ORDER_TOTAL,
    valueType: ValueType.NOMINAL,
    value: 10_000,
    trigger: VoucherTrigger.MIN_PURCHASE_REWARD,
    triggerMinPurchase: 100_000,
    validDays: 30,
  },
  {
    name: 'Voucher Referral',
    description: 'Hadiah untuk pengguna baru yang mendaftar dengan kode referral.',
    scope: VoucherScope.ORDER_TOTAL,
    valueType: ValueType.NOMINAL,
    value: 15_000,
    minPurchase: 50_000,
    trigger: VoucherTrigger.REFERRAL,
    validDays: 30,
  },
  {
    name: 'Gratis Ongkir',
    description: 'Hadiah setiap 3 transaksi selesai.',
    scope: VoucherScope.SHIPPING,
    valueType: ValueType.PERCENTAGE,
    value: 100,
    maxDiscount: 20_000,
    trigger: VoucherTrigger.ORDER_COUNT_REWARD,
    triggerOrderCount: 3,
    validDays: 30,
  },
];
