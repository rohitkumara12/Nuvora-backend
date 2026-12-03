/**
 * Data katalog untuk seed development.
 * stock: jumlah stok awal per toko, key = nama toko. 0 = stok habis (produk tetap tampil).
 */

export type SeedProduct = {
  name: string;
  description: string;
  price: number; // Rupiah
  weightGram: number;
  stock: Record<string, number>;
};

export type SeedCategory = {
  name: string;
  description: string;
  products: SeedProduct[];
};

const JKT = 'Nuvora Jakarta Pusat';
const BDG = 'Nuvora Bandung';

export const SEED_CATEGORIES: SeedCategory[] = [
  {
    name: 'Sayur & Buah',
    description: 'Sayuran dan buah segar setiap hari.',
    products: [
      { name: 'Bayam Hijau 250 g', description: 'Bayam hijau segar, cocok untuk sayur bening.', price: 6500, weightGram: 250, stock: { [JKT]: 40, [BDG]: 25 } },
      { name: 'Wortel Lokal 500 g', description: 'Wortel lokal manis dan renyah.', price: 9000, weightGram: 500, stock: { [JKT]: 35, [BDG]: 30 } },
      { name: 'Tomat Merah 500 g', description: 'Tomat merah segar untuk sambal dan masakan.', price: 11000, weightGram: 500, stock: { [JKT]: 20, [BDG]: 0 } },
      { name: 'Pisang Cavendish 1 kg', description: 'Pisang cavendish matang, manis dan lembut.', price: 28000, weightGram: 1000, stock: { [JKT]: 15, [BDG]: 18 } },
      { name: 'Apel Fuji 1 kg', description: 'Apel fuji impor, renyah dan manis.', price: 45000, weightGram: 1000, stock: { [JKT]: 12, [BDG]: 8 } },
    ],
  },
  {
    name: 'Daging & Seafood',
    description: 'Daging, ayam, dan hasil laut pilihan.',
    products: [
      { name: 'Dada Ayam Fillet 500 g', description: 'Dada ayam tanpa tulang dan kulit.', price: 38000, weightGram: 500, stock: { [JKT]: 25, [BDG]: 20 } },
      { name: 'Daging Sapi Has Dalam 500 g', description: 'Tenderloin sapi lokal, empuk untuk steak.', price: 85000, weightGram: 500, stock: { [JKT]: 10, [BDG]: 0 } },
      { name: 'Udang Vaname 500 g', description: 'Udang vaname segar ukuran sedang.', price: 62000, weightGram: 500, stock: { [JKT]: 0, [BDG]: 12 } },
      { name: 'Ikan Salmon Fillet 250 g', description: 'Salmon fillet impor, kaya omega-3.', price: 95000, weightGram: 250, stock: { [JKT]: 8, [BDG]: 5 } },
    ],
  },
  {
    name: 'Susu & Telur',
    description: 'Produk susu, keju, yogurt, dan telur.',
    products: [
      { name: 'Telur Ayam Negeri 10 butir', description: 'Telur ayam negeri segar.', price: 24000, weightGram: 650, stock: { [JKT]: 50, [BDG]: 45 } },
      { name: 'Susu UHT Full Cream 1 L', description: 'Susu UHT full cream, tanpa pengawet.', price: 19500, weightGram: 1050, stock: { [JKT]: 60, [BDG]: 40 } },
      { name: 'Yogurt Plain 500 g', description: 'Yogurt plain tanpa gula tambahan.', price: 32000, weightGram: 500, stock: { [JKT]: 15, [BDG]: 10 } },
      { name: 'Keju Cheddar 165 g', description: 'Keju cheddar olahan, cocok untuk roti.', price: 27500, weightGram: 165, stock: { [JKT]: 30, [BDG]: 22 } },
    ],
  },
  {
    name: 'Bahan Pokok',
    description: 'Beras, minyak, gula, dan kebutuhan dapur.',
    products: [
      { name: 'Beras Pandan Wangi 5 kg', description: 'Beras pandan wangi pulen dan harum.', price: 82000, weightGram: 5000, stock: { [JKT]: 30, [BDG]: 35 } },
      { name: 'Minyak Goreng 2 L', description: 'Minyak goreng sawit kemasan pouch.', price: 36000, weightGram: 1850, stock: { [JKT]: 45, [BDG]: 40 } },
      { name: 'Gula Pasir 1 kg', description: 'Gula pasir putih kristal.', price: 18000, weightGram: 1000, stock: { [JKT]: 40, [BDG]: 38 } },
      { name: 'Tepung Terigu 1 kg', description: 'Tepung terigu protein sedang serbaguna.', price: 14500, weightGram: 1000, stock: { [JKT]: 25, [BDG]: 20 } },
    ],
  },
  {
    name: 'Minuman',
    description: 'Air mineral, kopi, teh, dan jus.',
    products: [
      { name: 'Air Mineral 600 ml (isi 24)', description: 'Air mineral kemasan botol, 1 dus.', price: 52000, weightGram: 15000, stock: { [JKT]: 20, [BDG]: 15 } },
      { name: 'Kopi Bubuk Arabika 200 g', description: 'Kopi arabika Gayo, sangrai medium.', price: 58000, weightGram: 200, stock: { [JKT]: 18, [BDG]: 12 } },
      { name: 'Teh Celup Melati (isi 25)', description: 'Teh hitam aroma melati.', price: 8500, weightGram: 50, stock: { [JKT]: 55, [BDG]: 50 } },
      { name: 'Jus Jeruk 1 L', description: 'Jus jeruk tanpa tambahan gula.', price: 29000, weightGram: 1050, stock: { [JKT]: 0, [BDG]: 0 } },
    ],
  },
  {
    name: 'Makanan Ringan',
    description: 'Camilan, biskuit, dan cokelat.',
    products: [
      { name: 'Keripik Kentang Original 68 g', description: 'Keripik kentang rasa original.', price: 12500, weightGram: 68, stock: { [JKT]: 40, [BDG]: 35 } },
      { name: 'Biskuit Gandum 200 g', description: 'Biskuit gandum utuh tinggi serat.', price: 15000, weightGram: 200, stock: { [JKT]: 30, [BDG]: 28 } },
      { name: 'Cokelat Batang Susu 100 g', description: 'Cokelat susu batangan.', price: 21000, weightGram: 100, stock: { [JKT]: 25, [BDG]: 0 } },
    ],
  },
];
