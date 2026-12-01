import * as z from 'zod';

// FEATURE 1 - SPRINT 1: Nearest Store
export const getNearestStoreSchema = z.object({
  query: z.object({
    latitude: z
      .string()
      .trim()
      .min(1, 'Latitude is required')
      .pipe(
        z.coerce
          .number<string>()
          .min(-90, 'Latitude must be between -90 and 90')
          .max(90, 'Latitude must be between -90 and 90'),
      ),

    longitude: z
      .string()
      .trim()
      .min(1, 'Longitude is required')
      .pipe(
        z.coerce
          .number<string>()
          .min(-180, 'Longitude must be between -180 and 180')
          .max(180, 'Longitude must be between -180 and 180'),
      ),
  }),
});

export type GetNearestStoreInput = z.infer<
  typeof getNearestStoreSchema
>;