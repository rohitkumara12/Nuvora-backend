import { Router } from 'express';
import { StoresController } from './stores.controller';

export const StoresRoute = Router();

// FEATURE 1 - SPRINT 1: Main Store
StoresRoute.get(
  '/main',
  StoresController.getMainStore,
);

// FEATURE 1 - SPRINT 1: Nearest Store
StoresRoute.get(
  '/nearest',
  StoresController.getNearestStore,
);