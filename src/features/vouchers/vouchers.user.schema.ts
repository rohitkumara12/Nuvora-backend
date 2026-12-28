import { VoucherScope } from '@prisma/client';
import { z } from 'zod';
import { paginationQuerySchema } from '../../utils/pagination';
import { USER_VOUCHER_STATUSES } from './voucher-usability';

// FEATURE 2 - SPRINT 5: Voucher Saya

export const MY_VOUCHER_SORT_FIELDS = ['createdAt', 'expiresAt'] as const;

// Nilai kosong dari form GET ("?scope=&status=") dianggap tidak diisi.
const emptyToUndefined = (v: unknown) => (v === '' ? undefined : v);

/** GET /vouchers?page=&limit=&status=&scope=&sortBy=&order= */
export const listMyVouchersQuerySchema = paginationQuerySchema.extend({
  status: z.preprocess(emptyToUndefined, z.enum(USER_VOUCHER_STATUSES, { error: 'Status tidak valid' }).optional()),
  scope: z.preprocess(emptyToUndefined, z.enum(VoucherScope, { error: 'Jenis voucher tidak valid' }).optional()),
  sortBy: z
    .enum(MY_VOUCHER_SORT_FIELDS, { error: `sortBy harus salah satu dari: ${MY_VOUCHER_SORT_FIELDS.join(', ')}` })
    .default('createdAt'),
  order: z.enum(['asc', 'desc'], { error: 'order harus asc atau desc' }).default('desc'),
});

export type ListMyVouchersQuery = z.infer<typeof listMyVouchersQuerySchema>;
