import { DiscountType, ValueType } from '@prisma/client';
import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';

// FEATURE 2 - SPRINT 3: Diskon admin

export const DISCOUNT_NAME_MIN = 3;
export const DISCOUNT_NAME_MAX = 100;
export const DISCOUNT_PERCENT_MAX = 100;
/** Batas nominal (Rupiah) untuk nilai potongan, minimal belanja, dan maksimal potongan. */
export const DISCOUNT_NOMINAL_MAX = 100_000_000;
/** Batas jumlah beli / gratis untuk BUY_X_GET_Y. */
export const DISCOUNT_QTY_MAX = 100;
/** Periode terpanjang satu diskon. */
export const DISCOUNT_MAX_DAYS = 366;
const DAY_MS = 86_400_000;

/**
 * Zod 4 tetap menjalankan refine walau field lain gagal (mis. tanggal masih string).
 * Aturan lintas field hanya dicek setelah semua field dasar valid.
 */
const whenValid = { when: (payload: { issues: readonly unknown[] }) => payload.issues.length === 0 };

export const DISCOUNT_STATUSES = ['active', 'scheduled', 'expired', 'inactive'] as const;
export type DiscountStatus = (typeof DISCOUNT_STATUSES)[number];

/** Diskon yang menempel ke satu produk. Hanya boleh satu yang aktif per produk + toko di periode yang sama. */
export const PRODUCT_DISCOUNT_TYPES: readonly DiscountType[] = [DiscountType.DIRECT, DiscountType.BUY_X_GET_Y];

// Nilai kosong dari form GET ("?type=&status=") dianggap tidak diisi.
const emptyToUndefined = (v: unknown) => (v === '' ? undefined : v);

const name = z
  .string({ error: 'Nama diskon wajib diisi' })
  .trim()
  .transform((v) => v.replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(1, { error: 'Nama diskon wajib diisi', abort: true })
      .min(DISCOUNT_NAME_MIN, { error: `Nama diskon minimal ${DISCOUNT_NAME_MIN} karakter`, abort: true })
      .max(DISCOUNT_NAME_MAX, `Nama diskon maksimal ${DISCOUNT_NAME_MAX} karakter`),
  );

// Body JSON: angka sudah berupa number, jadi tanpa z.coerce.
const rupiah = (label: string) =>
  z
    .number({ error: `${label} wajib diisi dan berupa angka` })
    .int(`${label} harus bilangan bulat`)
    .min(1, `${label} minimal 1`)
    .max(DISCOUNT_NOMINAL_MAX, `${label} maksimal ${DISCOUNT_NOMINAL_MAX.toLocaleString('id-ID')}`);

const qty = (label: string) =>
  z
    .number({ error: `${label} wajib diisi dan berupa angka` })
    .int(`${label} harus bilangan bulat`)
    .min(1, `${label} minimal 1`)
    .max(DISCOUNT_QTY_MAX, `${label} maksimal ${DISCOUNT_QTY_MAX}`);

/** ISO 8601 dengan zona waktu (Z atau +07:00), supaya tidak ada tebakan zona waktu di server. */
const dateTime = (label: string) =>
  z.iso
    .datetime({ offset: true, error: `${label} wajib diisi dengan format tanggal & waktu ISO 8601 berzona waktu` })
    .transform((s) => new Date(s));

const valueType = z.enum([ValueType.PERCENTAGE, ValueType.NOMINAL], { error: 'Pilih persen atau nominal' });
const productId = z.uuid('Produk wajib dipilih');
const isActive = z.boolean({ error: 'Status aktif harus true atau false' });

const base = {
  name,
  startAt: dateTime('Tanggal mulai'),
  endAt: dateTime('Tanggal berakhir'),
  isActive: isActive.default(true),
  // Hanya dipakai saat membuat. Wajib untuk super admin (dicek di service); store admin selalu tokonya.
  storeId: z.uuid('ID toko tidak valid').optional(),
};

const directRules = z.object({
  ...base,
  type: z.literal(DiscountType.DIRECT),
  productId,
  valueType,
  value: rupiah('Nilai diskon'),
});

const minPurchaseRules = z.object({
  ...base,
  type: z.literal(DiscountType.MIN_PURCHASE),
  valueType,
  value: rupiah('Nilai diskon'),
  minPurchase: rupiah('Minimal belanja'),
  maxDiscount: rupiah('Maksimal potongan').nullish(),
});

const buyXGetYRules = z.object({
  ...base,
  type: z.literal(DiscountType.BUY_X_GET_Y),
  productId,
  buyQty: qty('Jumlah beli').default(1),
  freeQty: qty('Jumlah gratis').default(1),
});

/**
 * Aturan lengkap satu diskon per tipe. Field yang tidak relevan untuk tipenya dibuang.
 * Dipakai saat membuat, dan untuk memvalidasi ulang data gabungan saat mengubah (PATCH).
 */
export const discountRulesSchema = z
  .discriminatedUnion('type', [directRules, minPurchaseRules, buyXGetYRules], {
    error: 'Tipe diskon harus DIRECT, MIN_PURCHASE, atau BUY_X_GET_Y',
  })
  .superRefine((v, ctx) => {
    if (v.endAt <= v.startAt) {
      ctx.addIssue({ code: 'custom', path: ['endAt'], message: 'Tanggal berakhir harus setelah tanggal mulai' });
    } else if (v.endAt.getTime() - v.startAt.getTime() > DISCOUNT_MAX_DAYS * DAY_MS) {
      ctx.addIssue({ code: 'custom', path: ['endAt'], message: `Periode diskon maksimal ${DISCOUNT_MAX_DAYS} hari` });
    }

    if (v.type === DiscountType.BUY_X_GET_Y) return;

    if (v.valueType === ValueType.PERCENTAGE && v.value > DISCOUNT_PERCENT_MAX) {
      ctx.addIssue({ code: 'custom', path: ['value'], message: `Persen diskon maksimal ${DISCOUNT_PERCENT_MAX}` });
    }

    if (v.type === DiscountType.MIN_PURCHASE) {
      if (v.valueType === ValueType.PERCENTAGE && v.maxDiscount == null) {
        ctx.addIssue({
          code: 'custom',
          path: ['maxDiscount'],
          message: 'Maksimal potongan wajib diisi untuk diskon persen',
        });
      }
      if (v.valueType === ValueType.NOMINAL && v.maxDiscount != null) {
        ctx.addIssue({ code: 'custom', path: ['maxDiscount'], message: 'Maksimal potongan hanya untuk diskon persen' });
      }
      if (v.valueType === ValueType.NOMINAL && v.value > v.minPurchase) {
        ctx.addIssue({ code: 'custom', path: ['value'], message: 'Potongan tidak boleh melebihi minimal belanja' });
      }
    }
  }, whenValid);

/** POST: aturan per tipe + tidak boleh membuat diskon yang sudah berakhir. */
export const createDiscountSchema = discountRulesSchema.refine((v) => v.endAt > new Date(), {
  ...whenValid,
  path: ['endAt'],
  message: 'Tanggal berakhir harus di masa depan',
});

/**
 * PATCH: semua opsional. Tipe dan toko tidak bisa diubah. Hasilnya digabung dengan data lama
 * lalu divalidasi ulang dengan `discountRulesSchema` di service.
 * `maxDiscount: null` = kosongkan.
 */
export const updateDiscountSchema = z
  .object({
    name: name.optional(),
    productId: productId.optional(),
    valueType: valueType.optional(),
    value: rupiah('Nilai diskon').optional(),
    minPurchase: rupiah('Minimal belanja').optional(),
    maxDiscount: rupiah('Maksimal potongan').nullable().optional(),
    buyQty: qty('Jumlah beli').optional(),
    freeQty: qty('Jumlah gratis').optional(),
    startAt: dateTime('Tanggal mulai').optional(),
    endAt: dateTime('Tanggal berakhir').optional(),
    isActive: isActive.optional(),
    type: z.never({ error: 'Tipe diskon tidak dapat diubah' }).optional(),
    storeId: z.never({ error: 'Toko diskon tidak dapat diubah' }).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { ...whenValid, message: 'Tidak ada data yang diubah' })
  .refine((v) => v.endAt === undefined || v.endAt > new Date(), {
    ...whenValid,
    path: ['endAt'],
    message: 'Tanggal berakhir harus di masa depan',
  });

/** GET /admin/discounts?page=&limit=&storeId=&search=&type=&status= */
export const listDiscountsQuerySchema = paginationQuerySchema.extend({
  storeId: z.preprocess(emptyToUndefined, z.uuid('ID toko tidak valid').optional()),
  search: z
    .string()
    .trim()
    .max(100, 'Pencarian maksimal 100 karakter')
    .optional()
    .transform((v) => v || undefined),
  type: z.preprocess(emptyToUndefined, z.enum(DiscountType, { error: 'Tipe diskon tidak valid' }).optional()),
  status: z.preprocess(emptyToUndefined, z.enum(DISCOUNT_STATUSES, { error: 'Status tidak valid' }).optional()),
});

// FEATURE 2 - SPRINT 4: Pratinjau diskon checkout (POST /api/discounts/apply)
export const CHECKOUT_ITEMS_MAX = 50;
/** Sama dengan batas jumlah di cart.schema.ts. */
export const CHECKOUT_QTY_MAX = 125;

export const applyDiscountsSchema = z.object({
  storeId: z.uuid('ID toko tidak valid'),
  items: z
    .array(
      z.object({
        productId: z.uuid('Produk tidak valid'),
        quantity: z
          .number({ error: 'Jumlah wajib diisi dan berupa angka' })
          .int('Jumlah harus bilangan bulat')
          .min(1, 'Jumlah minimal 1')
          .max(CHECKOUT_QTY_MAX, `Jumlah maksimal ${CHECKOUT_QTY_MAX}`),
      }),
      { error: 'Daftar produk wajib diisi' },
    )
    .min(1, 'Keranjang kosong')
    .max(CHECKOUT_ITEMS_MAX, `Maksimal ${CHECKOUT_ITEMS_MAX} produk`)
    .refine((items) => new Set(items.map((i) => i.productId)).size === items.length, {
      message: 'Produk di keranjang tidak boleh duplikat',
    }),
  shippingCost: z
    .number({ error: 'Ongkos kirim harus berupa angka' })
    .int('Ongkos kirim harus bilangan bulat')
    .min(0, 'Ongkos kirim minimal 0')
    .max(DISCOUNT_NOMINAL_MAX, 'Ongkos kirim terlalu besar')
    .default(0),
  /** Voucher milik pembeli (UserVoucher.id), opsional. */
  userVoucherId: z.uuid('Voucher tidak valid').optional(),
});

// FEATURE 2 - SPRINT 5: Cek voucher (POST /api/vouchers/validate). Sama dengan apply, tetapi voucher wajib.
export const validateVoucherSchema = applyDiscountsSchema.extend({
  userVoucherId: z.uuid('Voucher tidak valid'),
});

export const discountIdParamSchema = z.object({ id: z.uuid('ID diskon tidak valid') });

export type DiscountRules = z.infer<typeof discountRulesSchema>;
export type CreateDiscountInput = z.infer<typeof createDiscountSchema>;
export type UpdateDiscountInput = z.infer<typeof updateDiscountSchema>;
export type ListDiscountsQuery = z.infer<typeof listDiscountsQuerySchema>;
export type DiscountIdParam = z.infer<typeof discountIdParamSchema>;
export type ApplyDiscountsInput = z.infer<typeof applyDiscountsSchema>;
export type ValidateVoucherInput = z.infer<typeof validateVoucherSchema>;
