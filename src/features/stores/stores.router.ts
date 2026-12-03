import { Router } from 'express';
import { StoresController } from './stores.controller';

// Publik (tanpa login): dipakai homepage untuk memilih toko.
export const storesRouter = Router();

// FEATURE 1 - SPRINT 1: Main Store
storesRouter.get('/main', StoresController.getMainStore);

// FEATURE 1 - SPRINT 1: Nearest Store
storesRouter.get('/nearest', StoresController.getNearestStore);
