# Jurnal Stok

`stock-journal.service.ts` adalah **satu-satunya** jalan untuk mengubah `Stock.quantity`.
Setiap perubahan stok menulis satu baris `StockJournal` dan memperbarui stok di dalam satu
transaksi Prisma.

## Aturan

1. Jangan memanggil `tx.stock.update` / `prisma.stock.update` langsung untuk mengubah jumlah stok.
   Pakai `createStockJournal` atau `createStockJournals`.
2. Jurnal **append-only**: tidak pernah diubah atau dihapus. Kesalahan dikoreksi dengan jurnal
   baru ber-`reason` `ADJUSTMENT`.
3. Stok tidak pernah minus. Pengurangan yang melebihi stok ditolak dengan 409.
4. `quantity` selalu bilangan bulat positif. Arah perubahan ditentukan oleh `type`.

## Fungsi

```ts
import { createStockJournal, createStockJournals } from '../stocks/stock-journal.service';

createStockJournal(input: StockJournalInput, tx?: Prisma.TransactionClient): Promise<StockJournalResult>
createStockJournals(inputs: StockJournalInput[], tx?: Prisma.TransactionClient): Promise<StockJournalResult[]>
```

- **Tanpa `tx`**: fungsi membuka `prisma.$transaction` sendiri.
- **Dengan `tx`**: fungsi ikut transaksi pemanggil. Error dari fungsi ini membatalkan seluruh
  transaksi pemanggil (mis. order ikut batal bila stok kurang).
- `createStockJournals` memvalidasi semua item dulu, lalu memprosesnya berurutan
  (urut `storeId`, lalu `productId`, supaya urutan kunci baris konsisten dan tidak deadlock).
  Satu item gagal → semuanya batal. Input kosong → `[]`.

## Input (`StockJournalInput`)

| Field | Wajib | Keterangan |
|---|---|---|
| `storeId` | ya | Toko pemilik stok |
| `productId` | ya | Produk |
| `type` | ya | `IN` = tambah, `OUT` = kurang |
| `reason` | ya | Lihat tabel di bawah |
| `quantity` | ya | Bilangan bulat 1 … 2.147.483.647 |
| `note` | tidak | Di-trim; string kosong disimpan `null` |
| `createdById` | tidak | Admin yang mengubah, atau user pemesan untuk `ORDER`. `null` = proses sistem |
| `orderId` | tidak | Isi untuk `ORDER` / `ORDER_CANCEL` |
| `stockMutationId` | tidak | Isi untuk `MUTATION_IN` / `MUTATION_OUT` |

## Pasangan `type` × `reason`

| `reason` | `IN` | `OUT` | Dipakai untuk |
|---|---|---|---|
| `INITIAL` | ✓ | | Stok awal |
| `RESTOCK` | ✓ | | Barang masuk dari supplier |
| `ADJUSTMENT` | ✓ | ✓ | Koreksi / stock opname |
| `ORDER` | | ✓ | Pesanan dibuat (stok dipotong) |
| `ORDER_CANCEL` | ✓ | | Pesanan batal (stok dikembalikan) |
| `MUTATION_IN` | ✓ | | Terima mutasi dari toko lain |
| `MUTATION_OUT` | | ✓ | Kirim mutasi ke toko lain |

Pasangan lain ditolak dengan 400.

## Hasil (`StockJournalResult`)

Baris jurnal yang dibuat: `id`, `stockId`, `type`, `reason`, `quantity`, `quantityBefore`,
`quantityAfter`, `note`, `orderId`, `stockMutationId`, `createdById`, `createdAt`.
`quantityAfter` adalah stok terbaru.

## Error

| Status | Kapan | `details` |
|---|---|---|
| 400 | `quantity` bukan bilangan bulat positif atau melebihi batas | `{ quantity: [pesan] }` |
| 400 | `reason` tidak cocok dengan `type` | `{ reason: [pesan] }` |
| 409 | `OUT` melebihi stok, atau stok produk di toko itu belum ada | `{ storeId, productId, available, requested }` |
| 400 | `storeId` / `productId` / `orderId` / … tidak ada di DB (FK, `P2003`, lewat errorHandler) | — |

Validasi 400 terjadi sebelum menyentuh database. Pesan 409 sudah siap ditampilkan ke user,
mis. "Stok tidak mencukupi (tersedia 2, diminta 3)".

## Contoh untuk Fitur 3 (cart & order)

### Checkout: potong stok semua item

```ts
import { JournalReason, JournalType } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { createStockJournals } from '../stocks/stock-journal.service';

const order = await prisma.$transaction(
  async (tx) => {
    const order = await tx.order.create({ data: { /* ... */ } });

    await createStockJournals(
      items.map((item) => ({
        storeId: order.storeId,
        productId: item.productId,
        type: JournalType.OUT,
        reason: JournalReason.ORDER,
        quantity: item.quantity,
        orderId: order.id,
        createdById: userId,
      })),
      tx,
    );

    return order;
  },
  { timeout: 15_000 },
);
// Stok kurang → AppError 409 dilempar → order tidak jadi dibuat.
```

### Batal: kembalikan stok

Panggil di transaksi yang sama dengan perubahan status ke `CANCELLED`
(`order.service.ts` → `updateOrderStatus`):

```ts
const items = await tx.orderItem.findMany({ where: { orderId: order.id } });

await createStockJournals(
  items.map((item) => ({
    storeId: order.storeId,
    productId: item.productId,
    type: JournalType.IN,
    reason: JournalReason.ORDER_CANCEL,
    quantity: item.quantity,
    orderId: order.id,
    createdById: actor.id,
  })),
  tx,
);
```

Hanya kembalikan stok untuk pesanan yang memang sudah memotong stok, dan hanya sekali.

## Catatan transaksi

- Timeout transaksi interaktif Prisma bawaannya 5 detik. DB dev remote cukup lambat, jadi
  untuk order dengan banyak item beri `{ timeout: 15_000 }` di `prisma.$transaction` pemanggil.
- Di dalam transaksi, jangan panggil fungsi ini dengan `Promise.all` — satu transaksi memakai
  satu koneksi. Untuk banyak item pakai `createStockJournals`.
- Dua penambahan (`IN`) pertama yang bersamaan untuk stok yang belum ada bisa berujung 409
  "Data sudah ada" (`P2002`). Ulangi saja permintaannya.

## Endpoint inventori (admin)

Dipasang di `/api/admin/inventory` (`stocks.router.ts`), untuk super admin dan store admin.

**Aturan toko (semua endpoint di bawah, kecuali `/stores`):**
- Super admin **wajib** mengirim `storeId` → tanpa itu 400 `details.storeId` (tidak ada default toko utama).
- Store admin selalu memakai tokonya sendiri. `storeId` boleh kosong atau sama dengan tokonya;
  `storeId` toko lain → 403, akun tanpa toko → 403.
- `storeId` dikirim lewat **query** untuk GET/DELETE dan lewat **body** untuk POST/PUT.

| Method | Path | Keterangan |
|---|---|---|
| GET | `/` | Stok semua produk di satu toko. Query: `storeId`, `search` (nama produk/kategori), `stock` (`low` = 1–10, `empty` = 0 atau belum ada baris stok), `page`, `limit`. Respons `{ items, meta, store }`; tiap item punya `lastJournal` (perubahan terakhir atau `null`) |
| GET | `/stores` | Toko yang boleh dipilih (super admin: semua toko yang belum dihapus, toko utama pertama; store admin: tokonya) |
| GET | `/journals` | Riwayat jurnal satu produk di satu toko, terbaru dulu. Query: `productId` (wajib), `storeId`, `page`, `limit` |
| POST | `/adjustments` | Tambah/kurangi stok. Body: `storeId`, `productId`, `type` (`IN`/`OUT`), `reason`, `quantity` (1–100.000), `note`. 201 `{ message, data: { journal, stock } }` |
| POST | `/stocks` | Buat stok produk di toko. Body: `storeId`, `productId`, `quantity` (0–100.000), `note` (opsional, default "Stok awal"). Jumlah > 0 → jurnal `IN`/`INITIAL` dari 0; jumlah 0 → hanya baris stok (`journal: null`). 201. Sudah ada → 409 |
| PUT | `/stocks/:productId` | Set jumlah akhir (mis. stock opname). Body: `storeId`, `quantity` (0–100.000), `note` (**wajib**). Server menghitung selisih → jurnal `ADJUSTMENT` `IN`/`OUT`. Jumlah sama → 400; stok belum dibuat → 404 |
| DELETE | `/stocks/:productId?storeId=` | Kosongkan stok ke 0 (jurnal `OUT`/`ADJUSTMENT` sebesar sisa stok). Body opsional `{ note }` (default "Stok dikosongkan"). Baris stok & riwayat **tidak** dihapus. Sudah 0 → 400; stok belum dibuat → 404 |

Semua respons penulisan berbentuk `{ message, data: { journal, stock } }`.

Alasan manual di `/adjustments` hanya `RESTOCK` (khusus `IN`) dan `ADJUSTMENT` (`IN`/`OUT`, **catatan wajib**).
Alasan lain dibuat oleh sistem (order, mutasi, stok awal). Semua penulisan memakai `createStockJournal`,
jadi aturan stok tidak minus dan error 409 di atas berlaku. Set jumlah & kosongkan mengunci baris stok
(`SELECT … FOR UPDATE`) supaya hasil akhirnya tepat walau ada perubahan bersamaan.

## Test

```bash
npm test
```

Unit test memakai pengganti transaksi di memori dan tidak menyentuh database.
