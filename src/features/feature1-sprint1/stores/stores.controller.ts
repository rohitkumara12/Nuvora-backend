import { Request, Response } from 'express';
import { StoresService } from './stores.service';
import { validate } from '../../../validators/validate';
import { getNearestStoreSchema } from '../../../validators/stores.validator';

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
    const { query } = validate(getNearestStoreSchema, { query: req.query });

    const nearestStore = await StoresService.getNearestStore(
      query.latitude,
      query.longitude,
    );

    res.status(200).json({
      success: true,
      message: 'Nearest store retrieved successfully',
      data: nearestStore,
    });
  }
}