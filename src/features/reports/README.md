# Laporan penjualan (admin)

`/api/admin/reports/sales`. Hanya pesanan `CONFIRMED`, dikelompokkan menurut `confirmedAt` dalam bulan kalender WIB.

## Scope toko

| Aktor | Data |
|---|---|
| Super admin | Semua toko; `?storeId=` opsional (toko tidak ada → 404) |
| Store admin | Hanya tokonya; `?storeId=` toko lain → 403 |
| Store admin tanpa toko | 403 |

## Endpoint

| Method | Path | Query | Sukses |
|---|---|---|---|
| GET | `/monthly` | `year` (default tahun ini), `storeId` | 200 `{data: {year, store, months, totals}}`; `months` selalu 12 baris |
| GET | `/categories` | `month=YYYY-MM` (default bulan ini), `storeId`, `search`, `sortBy`, `order`, `page`, `limit` | 200 `{items, meta}` |
| GET | `/products` | sama | 200 `{items, meta}` |

`sortBy`: `revenue` (default), `quantity`, `name`. `store: null` = semua toko.

## Angka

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
