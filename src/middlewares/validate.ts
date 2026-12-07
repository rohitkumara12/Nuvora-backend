import type { RequestHandler } from 'express';
import { z } from 'zod';
import { AppError } from '../errors/appError';

type Schemas = {
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
};

const DEFAULT_MESSAGE: Record<keyof Schemas, string> = {
  body: 'Data tidak valid',
  query: 'Query tidak valid',
  params: 'Parameter URL tidak valid',
};

function check(part: keyof Schemas, schema: z.ZodType, value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const { formErrors, fieldErrors } = z.flattenError(result.error);
    // formErrors = error level objek (mis. dari .refine()), bukan per field.
    throw AppError.badRequest(formErrors[0] ?? DEFAULT_MESSAGE[part], fieldErrors);
  }
  return result.data;
}

/**
 * Validasi body, query, dan/atau params dengan schema zod.
 * Nilai aslinya diganti dengan hasil parse (sudah di-trim, di-coerce, diberi default),
 * jadi controller cukup membaca `req.body`, `req.query`, `req.params`.
 *
 * @example router.get('/users', validate({ query: listUsersQuerySchema }), controller.list)
 */
export const validate =
  (schemas: Schemas): RequestHandler =>
  (req, _res, next) => {
    if (schemas.params) req.params = check('params', schemas.params, req.params) as typeof req.params;
    if (schemas.query) {
      const query = check('query', schemas.query, req.query);
      // Di Express 5 `req.query` adalah getter (read-only), jadi ditimpa dengan defineProperty.
      Object.defineProperty(req, 'query', { value: query, writable: true, configurable: true, enumerable: true });
    }
    // Express 5: tanpa body/Content-Type JSON, req.body undefined → anggap objek kosong
    // supaya pesan error-nya per field ("Email wajib diisi"), bukan "expected object".
    if (schemas.body) req.body = check('body', schemas.body, req.body ?? {});
    next();
  };

/** Singkatan untuk `validate({ body: schema })`. */
export const validateBody = (schema: z.ZodType) => validate({ body: schema });
