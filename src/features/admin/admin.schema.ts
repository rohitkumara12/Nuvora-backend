import { z } from 'zod';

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

export type CreateStoreAdminInput = z.infer<typeof createStoreAdminSchema>;
export type UpdateStoreAdminInput = z.infer<typeof updateStoreAdminSchema>;
