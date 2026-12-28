import { Role } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../errors/appError';
import { wibMonthStart } from './report-period';
import type { ReportRange } from './report.query';
import type { ReportMonth } from './report.schema';

// Aturan toko dan periode semua laporan.
// Super admin: semua toko, bisa difilter per toko. Store admin: hanya tokonya.

export type ReportActor = { role: Role; storeId: string | null };

const NO_STORE = 'Akun Anda belum ditugaskan ke toko';
const OTHER_STORE = 'Anda hanya dapat melihat laporan toko Anda';

/** Toko yang dilaporkan. `undefined` = semua toko (hanya super admin). */
export function scopeReportStore(actor: ReportActor, requested?: string): string | undefined {
  if (actor.role === Role.SUPER_ADMIN) return requested;
  if (!actor.storeId) throw AppError.forbidden(NO_STORE);
  if (requested && requested !== actor.storeId) throw AppError.forbidden(OTHER_STORE);
  return actor.storeId;
}

/** `null` = semua toko. */
export async function resolveReportStore(actor: ReportActor, requested?: string) {
  const id = scopeReportStore(actor, requested);
  if (!id) return null;
  const store = await prisma.store.findFirst({ where: { id, deletedAt: null }, select: { id: true, name: true } });
  if (!store) throw AppError.notFound('Toko tidak ditemukan');
  return store;
}

/** Satu bulan kalender WIB. */
export function monthRange({ year, month }: ReportMonth, storeId?: string): ReportRange {
  return { start: wibMonthStart(year, month), end: wibMonthStart(year, month + 1), storeId };
}

/** bigint → number. JSON tidak mendukung bigint. */
export function toNumbers<T extends object>(row: T) {
  const entries = Object.entries(row).map(([key, value]) => [key, typeof value === 'bigint' ? Number(value) : value]);
  return Object.fromEntries(entries) as { [K in keyof T]: T[K] extends bigint ? number : T[K] };
}
