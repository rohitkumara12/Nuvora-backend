import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import type { AddCartItemInput } from './cart.schema';

export class CartService {
  /** Tambah produk ke keranjang user; jika sudah ada, jumlahnya ditambahkan. */
  static async addCartItem(userId: string, { productId, quantity }: AddCartItemInput) {
    const product = await prisma.product.findFirst({
      where: { id: productId, isActive: true, deletedAt: null },
      select: { id: true },
    });
    if (!product) throw AppError.notFound('Produk tidak ditemukan');

    return prisma.$transaction(async (tx) => {
      // Satu user hanya punya satu keranjang (userId unik).
      const cart = await tx.cart.upsert({
        where: { userId },
        update: {},
        create: { userId },
      });

      return tx.cartItem.upsert({
        where: { cartId_productId: { cartId: cart.id, productId: product.id } },
        update: { quantity: { increment: quantity } },
        create: { cartId: cart.id, productId: product.id, quantity },
      });
    });
  }
}
