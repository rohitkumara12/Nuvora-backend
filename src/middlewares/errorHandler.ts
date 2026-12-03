import type { ErrorRequestHandler, RequestHandler } from 'express';
import { MulterError } from 'multer';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { AppError } from '../errors/appError';
import { IMAGE_MAX_SIZE } from './upload';

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(AppError.notFound(`Route ${req.method} ${req.originalUrl} tidak ditemukan`));
};

const MULTER_MESSAGES: Partial<Record<MulterError['code'], string>> = {
  LIMIT_FILE_SIZE: `Ukuran file maksimal ${IMAGE_MAX_SIZE / 1024 / 1024}MB`,
  LIMIT_FILE_COUNT: 'Jumlah file melebihi batas',
  LIMIT_UNEXPECTED_FILE: 'Field file tidak dikenali atau jumlah file melebihi batas',
};

/** Ubah error dari library (multer, body-parser, zod, Prisma) menjadi AppError. */
function toAppError(err: unknown): AppError | null {
  if (err instanceof AppError) return err;

  if (err instanceof MulterError) {
    const message = MULTER_MESSAGES[err.code] ?? 'Upload file gagal';
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return new AppError(status, message, err.field ? { [err.field]: [message] } : undefined);
  }

  // Error dari express.json(): body bukan JSON valid / terlalu besar.
  if (typeof err === 'object' && err !== null && 'type' in err) {
    if (err.type === 'entity.parse.failed') return AppError.badRequest('Format JSON pada body tidak valid');
    if (err.type === 'entity.too.large') return new AppError(413, 'Ukuran body request terlalu besar');
  }

  // Cadangan jika ada schema zod yang di-parse langsung tanpa middleware validate.
  if (err instanceof z.ZodError) {
    const { formErrors, fieldErrors } = z.flattenError(err);
    return AppError.badRequest(formErrors[0] ?? 'Data tidak valid', fieldErrors);
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case 'P2002': // unique constraint
        return AppError.conflict('Data sudah ada');
      case 'P2025': // record tidak ditemukan (update/delete)
        return AppError.notFound();
      case 'P2003': // foreign key tidak valid
        return AppError.badRequest('Data relasi tidak ditemukan');
      case 'P2023': // format ID tidak valid
        return AppError.badRequest('Format ID tidak valid');
    }
  }

  return null;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const appError = toAppError(err);
  if (appError) {
    res.status(appError.status).json({ message: appError.message, details: appError.details });
    return;
  }

  console.error(err);
  res.status(500).json({ message: 'Terjadi kesalahan pada server' });
};
