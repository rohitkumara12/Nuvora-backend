/**
 * "Sayur & Buah" → "sayur-dan-buah". Huruf beraksen diubah ke huruf dasarnya (é → e).
 * Bisa menghasilkan string kosong jika teks tidak mengandung huruf/angka latin.
 */
export function slugify(text: string) {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' dan ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
