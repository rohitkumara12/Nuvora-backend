import type { Request, Response } from 'express';
import * as discounts from './discounts.admin.service';
import * as checkout from './discounts.checkout.service';
import type {
  ApplyDiscountsInput,
  CreateDiscountInput,
  DiscountIdParam,
  ListDiscountsQuery,
  UpdateDiscountInput,
} from './discounts.schema';

// ==================== ADMIN (super admin & store admin) ====================
// Query, params, dan body sudah divalidasi + di-parse oleh middleware `validate` di router.

// FEATURE 2 - SPRINT 3: Daftar diskon
export async function adminListDiscounts(req: Request, res: Response) {
  res.json(await discounts.listDiscounts(req.user!, req.query as unknown as ListDiscountsQuery));
}

// FEATURE 2 - SPRINT 3: Detail diskon
export async function adminGetDiscount(req: Request, res: Response) {
  const { id } = req.params as DiscountIdParam;
  res.json({ data: await discounts.getDiscount(req.user!, id) });
}

// FEATURE 2 - SPRINT 3: Buat diskon
export async function adminCreateDiscount(req: Request, res: Response) {
  const data = await discounts.createDiscount(req.user!, req.body as CreateDiscountInput);
  res.status(201).json({ message: `Diskon "${data.name}" berhasil dibuat`, data });
}

// FEATURE 2 - SPRINT 3: Ubah diskon
export async function adminUpdateDiscount(req: Request, res: Response) {
  const { id } = req.params as DiscountIdParam;
  const data = await discounts.updateDiscount(req.user!, id, req.body as UpdateDiscountInput);
  res.json({ message: `Diskon "${data.name}" berhasil diperbarui`, data });
}

// FEATURE 2 - SPRINT 3: Hapus diskon
export async function adminDeleteDiscount(req: Request, res: Response) {
  const { id } = req.params as DiscountIdParam;
  const data = await discounts.deleteDiscount(req.user!, id);
  res.json({ message: `Diskon "${data.name}" berhasil dihapus`, data });
}

// ==================== CHECKOUT (user login) ====================

// FEATURE 2 - SPRINT 4: Pratinjau diskon checkout. Tidak mengikat; pembuatan order menghitung ulang.
export async function applyDiscounts(req: Request, res: Response) {
  const { products: _products, ...data } = await checkout.calculateOrderDiscounts({
    ...(req.body as ApplyDiscountsInput),
    userId: req.user!.id,
  });
  res.json({ data });
}
