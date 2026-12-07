import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env';
import { AppError } from '../errors/appError';

/** Folder lokal untuk mode development (tanpa Supabase). Disajikan di `/api/uploads`. */
export const LOCAL_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
export const LOCAL_UPLOAD_ROUTE = '/api/uploads';

const supabase =
  env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
    ? createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
    : null;

/** Prefix URL publik file di bucket Supabase, mis. https://xyz.supabase.co/storage/v1/object/public/nuvora/ */
const supabasePublicPrefix = env.SUPABASE_URL
  ? `${env.SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/public/${env.SUPABASE_BUCKET}/`
  : null;

type ImageType = { ext: string; mime: string };

/**
 * Cek jenis file dari isi (magic bytes), bukan dari nama/mimetype kiriman browser
 * yang bisa dipalsukan. Return null jika bukan JPG/PNG/GIF.
 */
function detectImageType(buffer: Buffer): ImageType | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buffer.length >= 6 && /^GIF8[79]a$/.test(buffer.subarray(0, 6).toString('ascii'))) {
    return { ext: 'gif', mime: 'image/gif' };
  }
  return null;
}

/**
 * Simpan gambar ke storage dan kembalikan URL publiknya.
 * @param folder mis. "avatars", "products", "payment-proofs"
 */
export async function saveImage(file: Express.Multer.File, folder: string): Promise<string> {
  const type = detectImageType(file.buffer);
  if (!type) {
    throw AppError.badRequest('File bukan gambar yang valid', {
      [file.fieldname]: ['Isi file bukan gambar .jpg, .png, atau .gif'],
    });
  }

  const objectPath = `${folder}/${randomUUID()}.${type.ext}`;

  if (supabase) {
    const { error } = await supabase.storage
      .from(env.SUPABASE_BUCKET)
      .upload(objectPath, file.buffer, { contentType: type.mime, upsert: false });
    if (error) {
      console.error('Upload ke Supabase gagal:', error);
      throw AppError.serviceUnavailable('Gagal mengunggah file, coba lagi beberapa saat lagi');
    }
    return supabase.storage.from(env.SUPABASE_BUCKET).getPublicUrl(objectPath).data.publicUrl;
  }

  const target = path.join(LOCAL_UPLOAD_DIR, objectPath);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, file.buffer);
  // URL relatif: browser memuatnya lewat proxy /api di frontend (satu origin, tanpa masalah CORS).
  return `${LOCAL_UPLOAD_ROUTE}/${objectPath}`;
}

/**
 * Hapus file lama (mis. avatar sebelumnya). Tidak melempar error: kegagalan
 * menghapus file tidak boleh membatalkan proses utama, cukup dicatat di log.
 */
export async function deleteImage(url: string | null | undefined) {
  if (!url) return;
  try {
    if (supabase && supabasePublicPrefix && url.startsWith(supabasePublicPrefix)) {
      const objectPath = decodeURIComponent(url.slice(supabasePublicPrefix.length));
      const { error } = await supabase.storage.from(env.SUPABASE_BUCKET).remove([objectPath]);
      if (error) throw error;
      return;
    }

    if (url.startsWith(`${LOCAL_UPLOAD_ROUTE}/`)) {
      const target = path.resolve(LOCAL_UPLOAD_DIR, url.slice(LOCAL_UPLOAD_ROUTE.length + 1));
      // Cegah path traversal (mis. "../../.env"): file harus berada di dalam folder uploads.
      if (!target.startsWith(LOCAL_UPLOAD_DIR + path.sep)) return;
      await unlink(target);
    }
  } catch (error) {
    console.error(`Gagal menghapus file ${url}:`, error);
  }
}
