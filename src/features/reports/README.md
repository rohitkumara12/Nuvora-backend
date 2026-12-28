# Laporan admin

Scope toko dan bulan (kalender WIB) sama untuk semua laporan: `report-scope.ts`, `report-period.ts`.

## Scope toko

| Aktor | Data |
|---|---|
| Super admin | Semua toko; `?storeId=` opsional (toko tidak ada → 404) |
| Store admin | Hanya tokonya; `?storeId=` toko lain → 403 |
| Store admin tanpa toko | 403 |

## Laporan penjualan

`/api/admin/reports/sales`. Hanya pesanan `CONFIRMED`, dikelompokkan menurut `confirmedAt` dalam bulan kalender WIB.

### Endpoint

| Method | Path | Query | Sukses |
|---|---|---|---|
| GET | `/monthly` | `year` (default tahun ini), `storeId` | 200 `{data: {year, store, months, totals}}`; `months` selalu 12 baris |
| GET | `/categories` | `month=YYYY-MM` (default bulan ini), `storeId`, `search`, `sortBy`, `order`, `page`, `limit` | 200 `{items, meta}` |
| GET | `/products` | sama | 200 `{items, meta}` |

`sortBy`: `revenue` (default), `quantity`, `name`. `store: null` = semua toko.

### Angka

| Bulanan | Rumus |
|---|---|
| `grossSales` | Σ `subtotal` (harga kotor) |
| `discountTotal` | Σ diskon produk, MIN_PURCHASE, dan voucher belanja |
| `netSales` | `grossSales - discountTotal` |
| `shippingTotal` | Σ ongkir setelah voucher ongkir |
| `total` | Σ `Order.total` |

| Kategori / produk | Rumus |
|---|---|
| `quantity`, `freeQuantity` | Σ unit; unit gratis sudah termasuk di `quantity` |
| `discount` | Σ diskon produk per item |
| `revenue` | Σ `lineTotal` (setelah diskon produk) |

Jumlah `revenue` bisa **lebih besar** dari `netSales`, karena MIN_PURCHASE dan voucher memotong tingkat pesanan dan
tidak dibagi ke item. Laporan kategori memakai kategori saat dibeli; `categoryName` di laporan produk adalah kategori sekarang.

## Laporan stok

`/api/admin/reports/stock`. Dihitung dari `stock_journals`.

| Method | Path | Query | Sukses |
|---|---|---|---|
| GET | `/` | `month=YYYY-MM` (default bulan ini), `storeId`, `search`, `sortBy`, `order`, `page`, `limit` | 200 `{items, meta, store, totals}` |
| GET | `/:productId` | `month`, `storeId`, `type` (`IN`/`OUT`), `order` (default `desc`), `page`, `limit` | 200 `{items, meta, product, store, summary}`; produk tidak ada → 404 |

`sortBy`: `name` (default, `asc`), `openingStock`, `totalIn`, `totalOut`, `closingStock`.

| Angka | Rumus |
|---|---|
| `openingStock` | Σ jurnal sebelum awal bulan (`IN` +, `OUT` -) |
| `totalIn`, `totalOut` | Σ `quantity` jurnal di bulan itu |
| `closingStock` | `openingStock + totalIn - totalOut` |

- Berbeda dari Inventori, super admin boleh tanpa `storeId`: angka dijumlahkan dari semua toko.
- Ringkasan memuat semua produk. Produk terhapus hanya muncul bila stoknya bergerak di bulan itu.
- Toko terhapus tidak ikut, termasuk di bulan lama, supaya stok akhir sama dengan Inventori.
- `totals` mengikuti filter `search`. `summary` tidak terpengaruh filter `type`.
- `quantityBefore` / `quantityAfter` di riwayat adalah stok toko itu, bukan gabungan semua toko.

## Data uji penjualan

```bash
npm run seed:orders             # buat / buat ulang
npm run seed:orders -- --reset  # hapus
```

Pesanan `CONFIRMED` untuk bulan berjalan dan 2 bulan sebelumnya di semua toko aktif. Semuanya bernomor `SEED-*` dan
milik `pembeli.laporan@nuvora.dev` (tidak bisa login). Stok, jurnal, dan voucher tidak berubah.
