import type { Request, Response } from 'express';
import * as categoriesService from './categories.service';
import type { CategoryIdParam, ListCategoriesQuery } from './categories.schema';

// Query, params, dan body sudah divalidasi + di-parse oleh middleware `validate` di router.

export async function listCategories(req: Request, res: Response) {
  const result = await categoriesService.listCategories(req.query as unknown as ListCategoriesQuery);
  res.json(result);
}

export async function getCategory(req: Request, res: Response) {
  const { id } = req.params as unknown as CategoryIdParam;
  const data = await categoriesService.getCategory(id);
  res.json({ data });
}

export async function createCategory(req: Request, res: Response) {
  const data = await categoriesService.createCategory(req.body);
  res.status(201).json({ message: `Kategori "${data.name}" berhasil dibuat`, data });
}

export async function updateCategory(req: Request, res: Response) {
  const { id } = req.params as unknown as CategoryIdParam;
  const data = await categoriesService.updateCategory(id, req.body);
  res.json({ message: `Kategori "${data.name}" berhasil diperbarui`, data });
}

export async function deleteCategory(req: Request, res: Response) {
  const { id } = req.params as unknown as CategoryIdParam;
  const data = await categoriesService.deleteCategory(id);
  res.json({ message: `Kategori "${data.name}" berhasil dihapus`, data });
}

// FEATURE 1 - SPRINT 2: Category List publik
export async function listPublicCategories(_req: Request, res: Response) {
  const data = await categoriesService.listPublicCategories();
  res.json({ success: true, message: 'Categories retrieved successfully', data });
}
