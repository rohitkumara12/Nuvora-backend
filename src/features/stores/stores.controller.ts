import type { Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../../errors/appError';
import { StoresService } from './stores.service';
import * as adminStores from './stores.admin.service';
import { nearestStoreQuerySchema, type AdminListStoresQuery, type StoreIdParam } from './stores.schema';

export class StoresController {
  // FEATURE 1 - SPRINT 1: Main Store
  static async getMainStore(_req: Request, res: Response) {
    const mainStore = await StoresService.getMainStore();

    res.status(200).json({
      success: true,
      message: 'Main store retrieved successfully',
      data: mainStore,
    });
  }

  // ============================================================

  // FEATURE 1 - SPRINT 1: Nearest Store
  static async getNearestStore(req: Request, res: Response) {
    const parsed = nearestStoreQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw AppError.badRequest('Query tidak valid', z.flattenError(parsed.error).fieldErrors);
    }

    const nearestStore = await StoresService.getNearestStore(parsed.data.latitude, parsed.data.longitude);

    res.status(200).json({
      success: true,
      message: 'Nearest store retrieved successfully',
      data: nearestStore,
    });
  }
}

// ==================== ADMIN (super admin) ====================
// Query, params, dan body sudah divalidasi + di-parse oleh middleware `validate` di router.

// FEATURE 2 - SPRINT 3: Store List
export async function adminListStores(req: Request, res: Response) {
  res.json(await adminStores.listStores(req.query as unknown as AdminListStoresQuery));
}

// FEATURE 2 - SPRINT 3: Pilihan kota untuk form toko
export async function adminListCities(_req: Request, res: Response) {
  res.json({ data: await adminStores.listCities() });
}

// FEATURE 2 - SPRINT 3: Store Detail
export async function adminGetStore(req: Request, res: Response) {
  const { id } = req.params as StoreIdParam;
  res.json({ data: await adminStores.getStore(id) });
}

// FEATURE 2 - SPRINT 3: Create Store
export async function adminCreateStore(req: Request, res: Response) {
  const data = await adminStores.createStore(req.body);
  res.status(201).json({ message: `Toko "${data.name}" berhasil dibuat`, data });
}

// FEATURE 2 - SPRINT 3: Update Store
export async function adminUpdateStore(req: Request, res: Response) {
  const { id } = req.params as StoreIdParam;
  const data = await adminStores.updateStore(id, req.body);
  res.json({ message: `Toko "${data.name}" berhasil diperbarui`, data });
}

// FEATURE 2 - SPRINT 3: Delete Store
export async function adminDeleteStore(req: Request, res: Response) {
  const { id } = req.params as StoreIdParam;
  const data = await adminStores.deleteStore(id);
  res.json({ message: `Toko "${data.name}" berhasil dihapus`, data });
}
