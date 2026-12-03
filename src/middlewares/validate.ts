import type { RequestHandler } from 'express';
import { z } from 'zod';
import { AppError } from '../errors/appError';

/** Validasi `req.body` dengan schema zod; body diganti dengan hasil parse. */
export const validateBody =
  (schema: z.ZodType): RequestHandler =>
  (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const { formErrors, fieldErrors } = z.flattenError(result.error);
      // formErrors = error level objek (mis. dari .refine()), bukan per field.
      throw AppError.badRequest(formErrors[0] ?? 'Data tidak valid', fieldErrors);
    }
    req.body = result.data;
    next();
  };
