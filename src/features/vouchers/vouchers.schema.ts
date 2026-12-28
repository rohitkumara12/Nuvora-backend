import { ValueType, VoucherScope, VoucherTrigger } from '@prisma/client';
import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';
import { DISCOUNT_NOMINAL_MAX, DISCOUNT_PERCENT_MAX } from '../discounts/discounts.schema';

// FEATURE 2 - SPRINT 4: Voucher admin

export const VOUCHER_NAME_MIN = 3;
export const VOUCHER_NAME_MAX = 100;
export const VOUCHER_DESCRIPTION_MAX = 500;
export const VOUCHER_VALID_DAYS_MAX = 365;
export const VOUCHER_ORDER_COUNT_MAX = 1000;

/** Aturan lintas field hanya dicek setelah semua field dasar valid (lihat discounts.schema.ts). */
const whenValid = { when: (payload: { issues: readonly unknown[] }) => payload.issues.length === 0 };

export const VOUCHER_STATUSES = ['active', 'expired', 'inactive'] as const;
export type VoucherStatus = (typeof VOUCHER_STATUSES)[number];

// Nilai kosong dari form GET ("?scope=&status=") dianggap tidak diisi.
const emptyToUndefined = (v: unknown) => (v === '' ? undefined : v);

const name = z
  .string({ error: 'Nama voucher wajib diisi' })
  .trim()
  .transform((v) => v.replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(1, { error: 'Nama voucher wajib diisi', abort: true })
      .min(VOUCHER_NAME_MIN, { error: `Nama voucher minimal ${VOUCHER_NAME_MIN} karakter`, abort: true })
      .max(VOUCHER_NAME_MAX, `Nama voucher maksimal ${VOUCHER_NAME_MAX} karakter`),
  );

const description = z
  .string({ error: 'Deskripsi harus berupa teks' })
  .trim()
  .max(VOUCHER_DESCRIPTION_MAX, `Deskripsi maksimal ${VOUCHER_DESCRIPTION_MAX} karakter`)
  .nullish()
  .transform((v) => v || null);

const rupiah = (label: string) =>
  z
    .number({ error: `${label} wajib diisi dan berupa angka` })
    .int(`${label} harus bilangan bulat`)
    .min(1, `${label} minimal 1`)
    .max(DISCOUNT_NOMINAL_MAX, `${label} maksimal ${DISCOUNT_NOMINAL_MAX.toLocaleString('id-ID')}`);

/** ISO 8601 dengan zona waktu (Z atau +07:00). */
const dateTime = (label: string) =>
  z.iso
    .datetime({ offset: true, error: `${label} wajib diisi dengan format tanggal & waktu ISO 8601 berzona waktu` })
    .transform((s) => new Date(s));

const valueType = z.enum([ValueType.PERCENTAGE, ValueType.NOMINAL], { error: 'Pilih persen atau nominal' });
const productId = z.uuid('Produk wajib dipilih');
const isActive = z.boolean({ error: 'Status aktif harus true atau false' });
const trigger = z.enum(VoucherTrigger, { error: 'Pemicu voucher tidak valid' });
const orderCount = z
  .number({ error: 'Syarat jumlah pesanan wajib diisi dan berupa angka' })
  .int('Syarat jumlah pesanan harus bilangan bulat')
  .min(1, 'Syarat jumlah pesanan minimal 1')
  .max(VOUCHER_ORDER_COUNT_MAX, `Syarat jumlah pesanan maksimal ${VOUCHER_ORDER_COUNT_MAX}`);
const validDays = z
  .number({ error: 'Masa berlaku wajib diisi dan berupa angka' })
  .int('Masa berlaku harus bilangan bulat')
  .min(1, 'Masa berlaku minimal 1 hari')
  .max(VOUCHER_VALID_DAYS_MAX, `Masa berlaku maksimal ${VOUCHER_VALID_DAYS_MAX} hari`);

const base = {
  name,
  description,
  valueType,
  value: rupiah('Nilai voucher'),
  maxDiscount: rupiah('Maksimal potongan').nullish(),
  minPurchase: rupiah('Minimal belanja').nullish(),
  trigger: trigger.default(VoucherTrigger.MANUAL),
  triggerMinPurchase: rupiah('Syarat minimal belanja').nullish(),
  triggerOrderCount: orderCount.nullish(),
  validDays,
  expiresAt: dateTime('Tanggal kedaluwarsa').nullish(),
  isActive: isActive.default(true),
  // Hanya dipakai saat membuat. null/tanpa nilai = semua toko (hanya super admin, dicek di service).
  storeId: z.uuid('ID toko tidak valid').nullish(),
};

const productRules = z.object({ ...base, scope: z.literal(VoucherScope.PRODUCT), productId });
const orderTotalRules = z.object({ ...base, scope: z.literal(VoucherScope.ORDER_TOTAL) });
const shippingRules = z.object({ ...base, scope: z.literal(VoucherScope.SHIPPING) });

/**
 * Aturan lengkap satu voucher per scope. Field yang tidak relevan untuk scope-nya dibuang.
 * Dipakai saat membuat, dan untuk memvalidasi ulang data gabungan saat mengubah (PATCH).
 */
export const voucherRulesSchema = z
  .discriminatedUnion('scope', [productRules, orderTotalRules, shippingRules], {
    error: 'Jenis voucher harus PRODUCT, ORDER_TOTAL, atau SHIPPING',
  })
  .superRefine((v, ctx) => {
    if (v.valueType === ValueType.PERCENTAGE) {
      if (v.value > DISCOUNT_PERCENT_MAX) {
        ctx.addIssue({ code: 'custom', path: ['value'], message: `Persen voucher maksimal ${DISCOUNT_PERCENT_MAX}` });
      }
      if (v.maxDiscount == null) {
        ctx.addIssue({
          code: 'custom',
          path: ['maxDiscount'],
          message: 'Maksimal potongan wajib diisi untuk voucher persen',
        });
      }
    } else if (v.maxDiscount != null) {
      ctx.addIssue({ code: 'custom', path: ['maxDiscount'], message: 'Maksimal potongan hanya untuk voucher persen' });
    }

    if (v.trigger === VoucherTrigger.MIN_PURCHASE_REWARD && v.triggerMinPurchase == null) {
      ctx.addIssue({
        code: 'custom',
        path: ['triggerMinPurchase'],
        message: 'Syarat minimal belanja wajib diisi untuk pemicu ini',
      });
    }
    if (v.trigger === VoucherTrigger.ORDER_COUNT_REWARD && v.triggerOrderCount == null) {
      ctx.addIssue({
        code: 'custom',
        path: ['triggerOrderCount'],
        message: 'Syarat jumlah pesanan wajib diisi untuk pemicu ini',
      });
    }
  }, whenValid);

const futureMessage = 'Tanggal kedaluwarsa harus di masa depan';

/** POST: aturan per scope + kedaluwarsa (bila diisi) harus di masa depan. */
export const createVoucherSchema = voucherRulesSchema.refine((v) => !v.expiresAt || v.expiresAt > new Date(), {
  ...whenValid,
  path: ['expiresAt'],
  message: futureMessage,
});

/**
 * PATCH: semua opsional. Scope dan toko tidak bisa diubah. Hasilnya digabung dengan data lama
 * lalu divalidasi ulang dengan `voucherRulesSchema` di service. `null` = kosongkan.
 */
export const updateVoucherSchema = z
  .object({
    name: name.optional(),
    description: z
      .string({ error: 'Deskripsi harus berupa teks' })
      .trim()
      .max(VOUCHER_DESCRIPTION_MAX, `Deskripsi maksimal ${VOUCHER_DESCRIPTION_MAX} karakter`)
      .transform((v) => v || null)
      .nullable()
      .optional(),
    productId: productId.optional(),
    valueType: valueType.optional(),
    value: rupiah('Nilai voucher').optional(),
    maxDiscount: rupiah('Maksimal potongan').nullable().optional(),
    minPurchase: rupiah('Minimal belanja').nullable().optional(),
    trigger: trigger.optional(),
    triggerMinPurchase: rupiah('Syarat minimal belanja').nullable().optional(),
    triggerOrderCount: orderCount.nullable().optional(),
    validDays: validDays.optional(),
    expiresAt: dateTime('Tanggal kedaluwarsa').nullable().optional(),
    isActive: isActive.optional(),
    scope: z.never({ error: 'Jenis voucher tidak dapat diubah' }).optional(),
    storeId: z.never({ error: 'Toko voucher tidak dapat diubah' }).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { ...whenValid, message: 'Tidak ada data yang diubah' })
  .refine((v) => !v.expiresAt || v.expiresAt > new Date(), { ...whenValid, path: ['expiresAt'], message: futureMessage });

/** GET /admin/vouchers?page=&limit=&storeId=&search=&scope=&status= */
export const listVouchersQuerySchema = paginationQuerySchema.extend({
  storeId: z.preprocess(emptyToUndefined, z.uuid('ID toko tidak valid').optional()),
  search: z
    .string()
    .trim()
    .max(100, 'Pencarian maksimal 100 karakter')
    .optional()
    .transform((v) => v || undefined),
  scope: z.preprocess(emptyToUndefined, z.enum(VoucherScope, { error: 'Jenis voucher tidak valid' }).optional()),
  status: z.preprocess(emptyToUndefined, z.enum(VOUCHER_STATUSES, { error: 'Status tidak valid' }).optional()),
});

export const voucherIdParamSchema = z.object({ id: z.uuid('ID voucher tidak valid') });

export type VoucherRules = z.infer<typeof voucherRulesSchema>;
export type CreateVoucherInput = z.infer<typeof createVoucherSchema>;
export type UpdateVoucherInput = z.infer<typeof updateVoucherSchema>;
export type ListVouchersQuery = z.infer<typeof listVouchersQuerySchema>;
export type VoucherIdParam = z.infer<typeof voucherIdParamSchema>;
