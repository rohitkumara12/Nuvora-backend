import { z } from 'zod';

// FEATURE 1 - SPRINT 1: Nearest Store
export const nearestStoreQuerySchema = z.object({
  latitude: z.coerce
    .number({ error: 'Latitude wajib diisi dan berupa angka' })
    .min(-90, 'Latitude harus di antara -90 dan 90')
    .max(90, 'Latitude harus di antara -90 dan 90'),
  longitude: z.coerce
    .number({ error: 'Longitude wajib diisi dan berupa angka' })
    .min(-180, 'Longitude harus di antara -180 dan 180')
    .max(180, 'Longitude harus di antara -180 dan 180'),
});

export type NearestStoreQuery = z.infer<typeof nearestStoreQuerySchema>;
