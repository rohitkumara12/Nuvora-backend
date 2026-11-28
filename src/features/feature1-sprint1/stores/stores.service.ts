import { prisma } from '../../../config/prisma-client.config';
import { AppError } from '../../../errors/appError';
import { calculateDistance } from '../../../utils/haversine';

export class StoresService {
  // FEATURE 1 - SPRINT 1: Main Store
  static async getMainStore() {
    const store = await prisma.store.findFirst({
      where: {
        isMain: true,
        isActive: true,
        deletedAt: null,
      },
    });

    if (!store) {
      throw new AppError(404, 'Main store not found');
    }

    return {
      store,
      distanceKm: null,
      isServiceAvailable: true,
    };
  }

  // ============================================================

  // FEATURE 1 - SPRINT 1: Nearest Store
  static async getNearestStore(latitude: number, longitude: number) {
    const stores = await prisma.store.findMany({
      where: {
        isActive: true,
        deletedAt: null,
      },
    });

    if (stores.length === 0) {
      throw new AppError(404, 'No active stores found');
    }

    const storesWithDistance = stores.map((store) => ({
      store,
      distanceKm: calculateDistance(
        latitude,
        longitude,
        Number(store.latitude),
        Number(store.longitude),
      ),
    }));

    const nearestStore = storesWithDistance.reduce((nearest, current) =>
      current.distanceKm < nearest.distanceKm ? current : nearest,
    );

    return {
      store: nearestStore.store,
      distanceKm: Number(nearestStore.distanceKm.toFixed(2)),
      isServiceAvailable:
        nearestStore.distanceKm <= nearestStore.store.maxDistanceKm,
    };
  }
}