// Periode laporan memakai bulan kalender WIB (UTC+7, tanpa daylight saving).

const WIB_OFFSET_MS = 7 * 3_600_000;

/** Awal bulan WIB dalam UTC. `month` 1-12; 13 = Januari tahun berikutnya. */
export function wibMonthStart(year: number, month: number): Date {
  return new Date(Date.UTC(year, month - 1, 1) - WIB_OFFSET_MS);
}

/** Tahun dan bulan (1-12) saat ini di WIB. */
export function currentWibMonth(now = new Date()): { year: number; month: number } {
  const wib = new Date(now.getTime() + WIB_OFFSET_MS);
  return { year: wib.getUTCFullYear(), month: wib.getUTCMonth() + 1 };
}
