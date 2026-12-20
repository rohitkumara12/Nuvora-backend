import type { Request, Response } from 'express';
import * as inventory from './stocks.admin.service';
import type {
  AdjustStockInput,
  ClearStockInput,
  CreateStockInput,
  InventoryQuery,
  JournalQuery,
  SetStockInput,
  StockProductParam,
  StoreScopeQuery,
} from './stocks.schema';

// ==================== ADMIN (super admin & store admin) ====================
// Query & body sudah divalidasi + di-parse oleh middleware `validate` di router.

// FEATURE 2 - SPRINT 3: Pilihan toko di halaman inventori
export async function adminListInventoryStores(req: Request, res: Response) {
  res.json({ data: await inventory.listInventoryStores(req.user!) });
}

// FEATURE 2 - SPRINT 3: Daftar stok per toko
export async function adminListInventory(req: Request, res: Response) {
  res.json(await inventory.listInventory(req.user!, req.query as unknown as InventoryQuery));
}

// FEATURE 2 - SPRINT 3: Riwayat jurnal stok
export async function adminListStockJournals(req: Request, res: Response) {
  res.json(await inventory.listJournals(req.user!, req.query as unknown as JournalQuery));
}

// FEATURE 2 - SPRINT 3: Ubah stok manual
export async function adminAdjustStock(req: Request, res: Response) {
  const data = await inventory.adjustStock(req.user!, req.body as AdjustStockInput);
  res.status(201).json({ message: 'Stok berhasil diperbarui', data });
}

// FEATURE 2 - SPRINT 3: Buat stok produk di toko
export async function adminCreateStock(req: Request, res: Response) {
  const data = await inventory.createStock(req.user!, req.body as CreateStockInput);
  res.status(201).json({ message: 'Stok berhasil dibuat', data });
}

// FEATURE 2 - SPRINT 3: Set jumlah stok
export async function adminSetStock(req: Request, res: Response) {
  const { productId } = req.params as StockProductParam;
  const data = await inventory.setStockQuantity(req.user!, productId, req.body as SetStockInput);
  res.json({ message: 'Stok berhasil diperbarui', data });
}

// FEATURE 2 - SPRINT 3: Kosongkan stok
export async function adminClearStock(req: Request, res: Response) {
  const { productId } = req.params as StockProductParam;
  const { storeId } = req.query as unknown as StoreScopeQuery;
  const data = await inventory.clearStock(req.user!, productId, storeId, req.body as ClearStockInput);
  res.json({ message: 'Stok berhasil dikosongkan', data });
}
