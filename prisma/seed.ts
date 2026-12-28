/**
 * Seed data awal untuk development: 2 toko, akun Super Admin & Store Admin,
 * serta kategori, produk, dan stok awal per toko (lihat seed-data/catalog.ts).
 * Jalankan: npx prisma db seed
 *
 * Aman dijalankan berulang (pakai upsert).
 */
import 'dotenv/config';
import bcrypt from 'bcrypt';
import { JournalReason, JournalType, PrismaClient, Role } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { SEED_CATEGORIES } from './seed-data/catalog';
import { SEED_VOUCHERS } from './seed-data/vouchers';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? 'Admin123!';

async function main() {
  // Lokasi minimal untuk toko utama. Nanti bisa diganti dengan data RajaOngkir.
  const province = await prisma.province.upsert({
    where: { id: 6 },
    update: {},
    create: { id: 6, name: 'DKI Jakarta' },
  });
  const city = await prisma.city.upsert({
    where: { id: 152 },
    update: {},
    create: { id: 152, provinceId: province.id, name: 'Jakarta Pusat', type: 'Kota', postalCode: '10540' },
  });

  const mainStore = await prisma.store.upsert({
    where: { name: 'Nuvora Jakarta Pusat' },
    update: {},
    create: {
      name: 'Nuvora Jakarta Pusat',
      addressLine: 'Jl. MH Thamrin No. 1',
      cityId: city.id,
      latitude: -6.193125,
      longitude: 106.82181,
      maxDistanceKm: 20,
      isMain: true,
    },
  });

  // Toko kedua, supaya stok per toko bisa berbeda.
  const jabar = await prisma.province.upsert({
    where: { id: 9 },
    update: {},
    create: { id: 9, name: 'Jawa Barat' },
  });
  const bandung = await prisma.city.upsert({
    where: { id: 23 },
    update: {},
    create: { id: 23, provinceId: jabar.id, name: 'Bandung', type: 'Kota', postalCode: '40111' },
  });
  const bandungStore = await prisma.store.upsert({
    where: { name: 'Nuvora Bandung' },
    update: {},
    create: {
      name: 'Nuvora Bandung',
      addressLine: 'Jl. Asia Afrika No. 8',
      cityId: bandung.id,
      latitude: -6.921553,
      longitude: 107.607064,
      maxDistanceKm: 20,
    },
  });

  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);

  const superAdmin = await prisma.user.upsert({
    where: { email: 'superadmin@nuvora.dev' },
    update: {},
    create: {
      email: 'superadmin@nuvora.dev',
      name: 'Super Admin',
      passwordHash,
      role: Role.SUPER_ADMIN,
      isVerified: true,
      referralCode: 'SUPERADM',
    },
  });

  const storeAdmin = await prisma.user.upsert({
    where: { email: 'storeadmin@nuvora.dev' },
    update: {},
    create: {
      email: 'storeadmin@nuvora.dev',
      name: 'Store Admin Jakpus',
      passwordHash,
      role: Role.STORE_ADMIN,
      storeId: mainStore.id,
      isVerified: true,
      referralCode: 'STOREADM',
    },
  });
  
  const ianSuperAdmin = await prisma.user.upsert({
    where: { email: 'ian.ongkoyoyo@nuvora.dev' },
    update: {},
    create: {
      email: 'ian.ongkoyoyo@nuvora.dev',
      name: 'Ian Ongkoyoyo',
      passwordHash: await bcrypt.hash('Abc12345!', 10),
      role: Role.SUPER_ADMIN,
      isVerified: true,
      referralCode: 'IANONGKO',
    },
  });

  console.table([
    { role: superAdmin.role, email: superAdmin.email },
    { role: ianSuperAdmin.role, email: ianSuperAdmin.email, password: 'Abc12345!' },
    { role: storeAdmin.role, email: storeAdmin.email, store: mainStore.name },
  ]);
  console.log(`Password kedua akun: ${process.env.SEED_ADMIN_PASSWORD ? '(dari SEED_ADMIN_PASSWORD)' : ADMIN_PASSWORD}`);

  await seedCatalog([mainStore, bandungStore], superAdmin.id);
  await seedVoucherTemplates(superAdmin.id);
}

function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/&/g, 'dan')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Kategori, produk, dan stok awal per toko.
 * Stok yang sudah ada TIDAK ditimpa, supaya perubahan stok dari dashboard tidak hilang
 * saat seed dijalankan ulang. Stok awal > 0 dicatat di jurnal (reason INITIAL).
 */
async function seedCatalog(stores: { id: string; name: string }[], createdById: string) {
  const storeByName = new Map(stores.map((s) => [s.name, s]));
  let createdStocks = 0;

  for (const cat of SEED_CATEGORIES) {
    const category = await prisma.category.upsert({
      where: { slug: slugify(cat.name) },
      update: {},
      create: { name: cat.name, slug: slugify(cat.name), description: cat.description },
    });

    for (const p of cat.products) {
      const product = await prisma.product.upsert({
        where: { slug: slugify(p.name) },
        update: {},
        create: {
          categoryId: category.id,
          name: p.name,
          slug: slugify(p.name),
          description: p.description,
          price: p.price,
          weightGram: p.weightGram,
        },
      });

      for (const [storeName, quantity] of Object.entries(p.stock)) {
        const store = storeByName.get(storeName);
        if (!store) throw new Error(`Toko "${storeName}" tidak ada di seed`);

        const existing = await prisma.stock.findUnique({
          where: { storeId_productId: { storeId: store.id, productId: product.id } },
        });
        if (existing) continue;

        await prisma.$transaction(async (tx) => {
          const stock = await tx.stock.create({
            data: { storeId: store.id, productId: product.id, quantity },
          });
          if (quantity > 0) {
            await tx.stockJournal.create({
              data: {
                stockId: stock.id,
                type: JournalType.IN,
                reason: JournalReason.INITIAL,
                quantity,
                quantityBefore: 0,
                quantityAfter: quantity,
                note: 'Stok awal (seed)',
                createdById,
              },
            });
          }
        });
        createdStocks++;
      }
    }
  }

  const [categories, products] = await Promise.all([prisma.category.count(), prisma.product.count()]);
  console.log(`📦 Katalog: ${categories} kategori, ${products} produk, ${createdStocks} stok baru dibuat`);
}

/** Template voucher otomatis (semua toko). Pemicu yang sudah punya template global dilewati. */
async function seedVoucherTemplates(createdById: string) {
  let created = 0;
  for (const voucher of SEED_VOUCHERS) {
    const existing = await prisma.voucher.findFirst({
      where: { trigger: voucher.trigger, storeId: null, deletedAt: null },
      select: { id: true },
    });
    if (existing) continue;
    await prisma.voucher.create({ data: { ...voucher, createdById } });
    created++;
  }
  console.log(`🎟️ Template voucher: ${created} baru dibuat`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
