/**
 * Pesanan selesai (CONFIRMED) palsu selama 3 bulan di semua toko aktif, untuk menguji laporan
 * penjualan sebelum checkout (Fitur 3) selesai.
 *
 * Buat / buat ulang : npm run seed:orders
 * Hapus saja        : npm run seed:orders -- --reset
 *
 * Hanya menyentuh pesanan bernomor SEED-* milik pembeli dummy. Stok, jurnal, dan voucher tidak berubah.
 */
import 'dotenv/config';
import { OrderStatus, PaymentMethod, Prisma, PrismaClient, Role } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { currentWibMonth } from '../src/features/reports/report-period';
import { buildSeedOrders, SEED_ORDER_PREFIX, type SeedOrder } from './seed-data/orders';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const BUYER_EMAIL = 'pembeli.laporan@nuvora.dev';

/** Akun khusus tanpa password (tidak bisa login), supaya hitungan voucher user asli tidak berubah. */
function upsertBuyer() {
  return prisma.user.upsert({
    where: { email: BUYER_EMAIL },
    update: {},
    create: {
      email: BUYER_EMAIL,
      name: 'Pembeli Dummy Laporan',
      role: Role.USER,
      isVerified: true,
      referralCode: 'SEEDLAPORN',
    },
    select: { id: true },
  });
}

async function loadStores() {
  const stores = await prisma.store.findMany({
    where: { deletedAt: null, isActive: true },
    orderBy: [{ isMain: 'desc' }, { name: 'asc' }],
    select: {
      id: true,
      name: true,
      addressLine: true,
      cityId: true,
      latitude: true,
      longitude: true,
      stocks: {
        where: { product: { deletedAt: null, isActive: true } },
        orderBy: { productId: 'asc' },
        select: { product: { select: { id: true, name: true, price: true, categoryId: true } } },
      },
    },
  });
  return stores
    .map(({ stocks, ...store }) => ({ ...store, products: stocks.map((s) => s.product) }))
    .filter((store) => store.products.length > 0);
}

type Store = Awaited<ReturnType<typeof loadStores>>[number];

function toOrderData({ items: _items, ...order }: SeedOrder, store: Store, userId: string): Prisma.OrderCreateManyInput {
  return {
    ...order,
    userId,
    recipientName: 'Pembeli Dummy',
    phone: '080000000000',
    addressLine: store.addressLine,
    cityId: store.cityId,
    latitude: store.latitude,
    longitude: store.longitude,
    status: OrderStatus.CONFIRMED,
    paymentMethod: PaymentMethod.MANUAL_TRANSFER,
    courier: 'jne',
    courierService: 'REG',
  };
}

async function deleteSeedOrders(tx: Prisma.TransactionClient, userId: string) {
  const where: Prisma.OrderWhereInput = { userId, orderNumber: { startsWith: SEED_ORDER_PREFIX } };
  await tx.orderItem.deleteMany({ where: { order: where } });
  const { count } = await tx.order.deleteMany({ where });
  return count;
}

async function insertOrders(tx: Prisma.TransactionClient, orders: SeedOrder[], stores: Store[], userId: string) {
  const storeById = new Map(stores.map((s) => [s.id, s]));
  const created = await tx.order.createManyAndReturn({
    data: orders.map((order) => toOrderData(order, storeById.get(order.storeId)!, userId)),
    select: { id: true, orderNumber: true },
  });
  const idByNumber = new Map(created.map((o) => [o.orderNumber, o.id]));
  await tx.orderItem.createMany({
    data: orders.flatMap(({ orderNumber, items }) =>
      items.map((item) => ({ ...item, orderId: idByNumber.get(orderNumber)! })),
    ),
  });
}

function printSummary(orders: SeedOrder[], stores: Store[]) {
  const rows = new Map<string, { toko: string; bulan: string; pesanan: number; penjualanBersih: number }>();
  for (const order of orders) {
    const { year, month } = currentWibMonth(order.confirmedAt);
    const bulan = `${year}-${String(month).padStart(2, '0')}`;
    const key = `${order.storeId}|${bulan}`;
    const toko = stores.find((s) => s.id === order.storeId)!.name;
    const row = rows.get(key) ?? { toko, bulan, pesanan: 0, penjualanBersih: 0 };
    row.pesanan += 1;
    row.penjualanBersih += order.subtotal - order.discountTotal;
    rows.set(key, row);
  }
  console.table([...rows.values()]);
}

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Seed pesanan tidak boleh dijalankan di production');
  const isReset = process.argv.includes('--reset');

  if (isReset) {
    const buyer = await prisma.user.findUnique({ where: { email: BUYER_EMAIL }, select: { id: true } });
    const deleted = buyer ? await prisma.$transaction((tx) => deleteSeedOrders(tx, buyer.id), { timeout: 60_000 }) : 0;
    console.log(`🧾 ${deleted} pesanan seed dihapus`);
    return;
  }

  const stores = await loadStores();
  if (stores.length === 0) throw new Error('Belum ada toko aktif yang punya produk. Jalankan dulu: npx prisma db seed');
  const orders = buildSeedOrders(stores, new Date());
  const buyer = await upsertBuyer();

  // Satu transaksi: bila gagal di tengah, pesanan seed lama tetap ada.
  const deleted = await prisma.$transaction(
    async (tx) => {
      const count = await deleteSeedOrders(tx, buyer.id);
      await insertOrders(tx, orders, stores, buyer.id);
      return count;
    },
    { timeout: 60_000 },
  );
  printSummary(orders, stores);
  console.log(`🧾 ${orders.length} pesanan seed dibuat, ${deleted} pesanan seed lama diganti`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
