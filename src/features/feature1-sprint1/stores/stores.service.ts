import type { Store } from '@prisma/client';
import { prisma } from '../../../config/prisma-client.config';
import { AppError } from '../../../errors/appError';
import { calculateDistance } from '../../../utils/haversine';

interface StoreWithDistance {
  store: Store;
  distanceKm: number;
}

export class StoresService {
  // FEATURE 1 - SPRINT 1: Find Main Store
  private static async findMainStore() {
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

    return store;
  }

  // FEATURE 1 - SPRINT 1: Main Store
  static async getMainStore() {
    const store = await this.findMainStore();

    return {
      store,
      distanceKm: null,
      isServiceAvailable: true,
    };
  }

  // ============================================================

  // FEATURE 1 - SPRINT 1: Find Active Stores
  private static async findActiveStores() {
    const stores = await prisma.store.findMany({
      where: {
        isActive: true,
        deletedAt: null,
      },
    });

    if (stores.length === 0) {
      throw new AppError(404, 'No active stores found');
    }

    return stores;
  }

  // FEATURE 1 - SPRINT 1: Calculate Store Distances
  private static getStoresWithDistance(
    stores: Store[],
    latitude: number,
    longitude: number,
  ): StoreWithDistance[] {
    return stores.map((store) => ({
      store,
      distanceKm: calculateDistance(
        latitude,
        longitude,
        Number(store.latitude),
        Number(store.longitude),
      ),
    }));
  }

  // FEATURE 1 - SPRINT 1: Find Nearest Store
  private static findNearestStore(stores: StoreWithDistance[]) {
    return stores.reduce((nearest, current) =>
      current.distanceKm < nearest.distanceKm ? current : nearest,
    );
  }

  // FEATURE 1 - SPRINT 1: Nearest Store Response
  private static buildNearestStoreResponse(nearestStore: StoreWithDistance) {
    return {
      store: nearestStore.store,
      distanceKm: Number(nearestStore.distanceKm.toFixed(2)),
      isServiceAvailable:
        nearestStore.distanceKm <= nearestStore.store.maxDistanceKm,
    };
  }

  // FEATURE 1 - SPRINT 1: Nearest Store
  static async getNearestStore(latitude: number, longitude: number) {
    const stores = await this.findActiveStores();
    const storesWithDistance = this.getStoresWithDistance(
      stores,
      latitude,
      longitude,
    );
    const nearestStore = this.findNearestStore(storesWithDistance);

    return this.buildNearestStoreResponse(nearestStore);
  }
}
