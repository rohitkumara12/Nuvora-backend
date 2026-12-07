import multer from 'multer';
import type { RequestHandler } from 'express';
import { AppError } from '../errors/appError';

/** Ketentuan gambar: .jpg, .jpeg, .png, .gif, maksimal 1MB. */
export const IMAGE_MAX_SIZE = 1 * 1024 * 1024;
export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/gif'] as const;
const IMAGE_EXTENSIONS = /\.(jpe?g|png|gif)$/i;

const imageUploader = multer({
  // File disimpan di memori dulu, lalu dikirim ke storage oleh service (lib/storage.ts).
  storage: multer.memoryStorage(),
  limits: { fileSize: IMAGE_MAX_SIZE, files: 10 },
  fileFilter: (_req, file, cb) => {
    const allowedType = (IMAGE_MIME_TYPES as readonly string[]).includes(file.mimetype);
    if (!allowedType || !IMAGE_EXTENSIONS.test(file.originalname)) {
      cb(
        AppError.badRequest('Format file tidak didukung. Gunakan .jpg, .jpeg, .png, atau .gif', {
          [file.fieldname]: ['Format file harus .jpg, .jpeg, .png, atau .gif'],
        }),
      );
      return;
    }
    cb(null, true);
  },
});

/** Upload satu gambar dari field `fieldName`, hasilnya di `req.file`. */
export function uploadImage(fieldName: string, { required = true } = {}): RequestHandler[] {
  return [
    imageUploader.single(fieldName),
    (req, _res, next) => {
      if (required && !req.file) {
        throw AppError.badRequest('File gambar wajib diunggah', { [fieldName]: ['File gambar wajib diunggah'] });
      }
      next();
    },
  ];
}

/** Upload banyak gambar dari field `fieldName` (mis. foto produk), hasilnya di `req.files`. */
export function uploadImages(fieldName: string, maxCount: number): RequestHandler {
  return imageUploader.array(fieldName, maxCount);
}
