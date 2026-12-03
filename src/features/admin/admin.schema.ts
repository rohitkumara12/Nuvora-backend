import { z } from 'zod';
import { Role } from '@prisma/client';
import { paginationQuerySchema } from '../../utils/pagination';

const name = z.string({ error: 'Nama wajib diisi' }).trim().min(2, 'Nama minimal 2 karakter').max(100);
const email = z.email('Format email tidak valid').trim().toLowerCase();
const storeId = z.uuid({ error: 'Toko wajib dipilih' });

// Tanpa password: store admin membuat password sendiri lewat link undangan di email.
export const createStoreAdminSchema = z.object({ name, email, storeId });

export const updateStoreAdminSchema = z
  .object({
    name: name.optional(),
    email: email.optional(),
    storeId: storeId.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'Tidak ada data yang diubah' });

export const userIdParamSchema = z.object({ id: z.uuid('ID user tidak valid') });

const search = z.string().trim().max(100, 'Pencarian maksimal 100 karakter').optional()
  // "?search=" (kosong) dianggap tidak mencari.
  .transform((v) => v || undefined);

export const listUsersQuerySchema = paginationQuerySchema.extend({
  search,
  role: z.enum(Role, { error: 'Role tidak valid' }).optional(),
});

export const listStoresQuerySchema = paginationQuerySchema.extend({ search });

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type ListStoresQuery = z.infer<typeof listStoresQuerySchema>;
export type CreateStoreAdminInput = z.infer<typeof createStoreAdminSchema>;
export type UpdateStoreAdminInput = z.infer<typeof updateStoreAdminSchema>;
