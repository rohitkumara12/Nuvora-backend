import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import { deleteImage } from '../../lib/storage';
import { saveImages } from './products.admin.service';
import { PRODUCT_IMAGES_MAX } from './products.schema';

// FEATURE 1 - SPRINT 2: Kelola foto produk (super admin)
// Urutan foto = sortOrder (0 = foto utama, tampil di katalog). Setiap operasi merapikan
// sortOrder menjadi 0..n-1 supaya urutannya selalu jelas.

const imageSelect = { id: true, url: true, sortOrder: true } satisfies Prisma.ProductImageSelect;
const imageOrder: Prisma.ProductImageOrderByWithRelationInput[] = [{ sortOrder: 'asc' }, { id: 'asc' }];

type Tx = Prisma.TransactionClient;

/**
 * Kunci baris produk sampai transaksi selesai, supaya dua request yang menambah/menghapus
 * foto bersamaan tidak melewati batas jumlah foto. Sekaligus memastikan produk ada.
 */
async function lockProduct(tx: Tx, productId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM products WHERE id = ${productId}::uuid AND deleted_at IS NULL FOR UPDATE`;
  if (rows.length === 0) throw AppError.notFound('Produk tidak ditemukan');
}

async function getImages(tx: Tx, productId: string) {
  return tx.productImage.findMany({ where: { productId }, select: imageSelect, orderBy: imageOrder });
}

/** Simpan urutan baru: foto ke-i mendapat sortOrder i. */
async function applyOrder(tx: Tx, imageIds: number[]) {
  await Promise.all(
    imageIds.map((id, sortOrder) => tx.productImage.update({ where: { id }, data: { sortOrder } })),
  );
}

async function findImageOrThrow(tx: Tx, productId: string, imageId: number) {
  const images = await getImages(tx, productId);
  const image = images.find((img) => img.id === imageId);
  if (!image) throw AppError.notFound('Foto tidak ditemukan pada produk ini');
  return { images, image };
}

// FEATURE 1 - SPRINT 2: Daftar foto produk
export async function listImages(productId: string) {
  const product = await prisma.product.findFirst({ where: { id: productId, deletedAt: null }, select: { id: true } });
  if (!product) throw AppError.notFound('Produk tidak ditemukan');
  return prisma.productImage.findMany({ where: { productId }, select: imageSelect, orderBy: imageOrder });
}

// FEATURE 1 - SPRINT 2: Upload foto produk (ditambahkan di belakang)
export async function uploadImages(productId: string, files: Express.Multer.File[]) {
  if (files.length === 0) {
    throw AppError.badRequest('Pilih minimal 1 foto', { images: ['Pilih minimal 1 foto'] });
  }

  // Cek awal sebelum upload, supaya tidak mengunggah file yang pasti ditolak.
  const current = await listImages(productId);
  assertWithinLimit(current.length, files.length);

  const urls = await saveImages(files);
  try {
    return await prisma.$transaction(async (tx) => {
      await lockProduct(tx, productId);
      const images = await getImages(tx, productId);
      assertWithinLimit(images.length, files.length); // cek ulang setelah dikunci

      await tx.productImage.createMany({
        data: urls.map((url, i) => ({ productId, url, sortOrder: images.length + i })),
      });
      const all = await getImages(tx, productId);
      await applyOrder(tx, all.map((img) => img.id));
      return getImages(tx, productId);
    });
  } catch (error) {
    await Promise.all(urls.map(deleteImage)); // jangan tinggalkan file yatim
    throw error;
  }
}

function assertWithinLimit(existing: number, adding: number) {
  if (existing + adding > PRODUCT_IMAGES_MAX) {
    const remaining = PRODUCT_IMAGES_MAX - existing;
    const message =
      remaining > 0
        ? `Produk sudah punya ${existing} foto, hanya bisa menambah ${remaining} lagi (maksimal ${PRODUCT_IMAGES_MAX})`
        : `Produk sudah mencapai batas ${PRODUCT_IMAGES_MAX} foto. Hapus foto lain terlebih dahulu.`;
    throw AppError.badRequest(message, { images: [message] });
  }
}

// FEATURE 1 - SPRINT 2: Hapus foto produk
/** Ditolak jika ini foto terakhir. Jika yang dihapus foto utama, foto berikutnya menjadi utama. */
export async function deleteImageFromProduct(productId: string, imageId: number) {
  const { images, removedUrl } = await prisma.$transaction(async (tx) => {
    await lockProduct(tx, productId);
    const { images, image } = await findImageOrThrow(tx, productId, imageId);
    if (images.length <= 1) {
      throw AppError.badRequest('Produk harus memiliki minimal 1 foto. Tambahkan foto lain sebelum menghapus foto ini.');
    }

    await tx.productImage.delete({ where: { id: imageId } });
    await applyOrder(tx, images.filter((img) => img.id !== imageId).map((img) => img.id));
    return { images: await getImages(tx, productId), removedUrl: image.url };
  });

  // File dihapus setelah DB berhasil diubah.
  await deleteImage(removedUrl);
  return images;
}

// FEATURE 1 - SPRINT 2: Set foto utama
/** Foto terpilih dipindah ke urutan pertama; urutan foto lain tidak berubah. */
export async function setPrimaryImage(productId: string, imageId: number) {
  return prisma.$transaction(async (tx) => {
    await lockProduct(tx, productId);
    const { images } = await findImageOrThrow(tx, productId, imageId);
    await applyOrder(tx, [imageId, ...images.filter((img) => img.id !== imageId).map((img) => img.id)]);
    return getImages(tx, productId);
  });
}
