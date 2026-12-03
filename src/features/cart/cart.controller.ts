import type { Request, Response } from 'express';
import { CartService } from './cart.service';

export class CartController {
  static async addCartItem(req: Request, res: Response) {
    // Body sudah divalidasi oleh validateBody(addCartItemSchema) di router.
    const item = await CartService.addCartItem(req.user!.id, req.body);

    res.status(201).json({
      success: true,
      message: 'Produk ditambahkan ke keranjang',
      data: item,
    });
  }
}
