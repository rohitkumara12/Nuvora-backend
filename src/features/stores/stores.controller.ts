import type { Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../../errors/appError';
import { StoresService } from './stores.service';
import { nearestStoreQuerySchema } from './stores.schema';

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
