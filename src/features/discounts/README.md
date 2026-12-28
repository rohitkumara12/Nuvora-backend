# Diskon (admin)

Diskon per toko, dikelola di `/api/admin/discounts`. Tabel `discounts` (model `Discount`).

## Scope toko

| Aktor | Membaca | Menulis |
|---|---|---|
| Super admin | Semua toko; `?storeId=` opsional sebagai filter | `storeId` **wajib** saat `POST` (400 `{storeId:['Pilih toko']}`) |
| Store admin | Hanya tokonya; `?storeId=` toko lain → 403 | Selalu tokonya; `storeId` toko lain → 403 |
| Store admin tanpa toko | 403 "Akun Anda belum ditugaskan ke toko" | 403 |

Diskon toko lain lewat `/:id` (detail/ubah/hapus) → **404**, supaya keberadaannya tidak bocor.

## Endpoint

| Method | Path | Sukses | Catatan |
|---|---|---|---|
| GET | `/` | 200 `{items, meta}` | `page, limit, storeId, search` (nama diskon/produk), `type`, `status` |
| GET | `/:id` | 200 `{data}` | |
| POST | `/` | 201 `{message, data}` | Body: aturan per tipe di bawah + `storeId` |
| PATCH | `/:id` | 200 `{message, data}` | Semua field opsional. `type` & `storeId` tidak bisa diubah (400). Data gabungan divalidasi ulang per tipe |
| DELETE | `/:id` | 200 `{message, data:{id,name}}` | Soft delete (`deletedAt`, `isActive=false`) |

## Aturan per tipe

Semua tipe: `name` (3–100), `startAt`/`endAt` ISO 8601 **dengan zona waktu** (`Z` atau `+07:00`),
`endAt > startAt`, periode ≤ 366 hari, `isActive` (default `true`). Saat membuat, `endAt` harus di masa depan.
Angka di body berupa number (bukan string). Field milik tipe lain dibuang dan disimpan `null`.

| Field | DIRECT | MIN_PURCHASE | BUY_X_GET_Y |
|---|---|---|---|
| `productId` | wajib | — | wajib |
| `valueType` | `PERCENTAGE` / `NOMINAL` | `PERCENTAGE` / `NOMINAL` | — |
| `value` | persen 1–100; nominal < harga produk | persen 1–100; nominal ≤ `minPurchase` | — |
| `minPurchase` | — | wajib | — |
| `maxDiscount` | — | wajib untuk persen; harus kosong untuk nominal | — |
| `buyQty` / `freeQty` | — | — | 1–100, default 1 / 1 |

Nominal dalam Rupiah, maksimal 100.000.000.

## Status (dihitung dari waktu server)

| status | Kondisi |
|---|---|
| `expired` | `endAt <= now` (walau nonaktif) |
| `inactive` | `isActive = false` dan belum berakhir |
| `scheduled` | aktif, `startAt > now` |
| `active` | aktif, `startAt <= now < endAt` |

## Tumpang tindih

Satu produk di satu toko hanya boleh punya **satu diskon produk aktif** (DIRECT atau BUY_X_GET_Y)
di periode yang beririsan → 409 dengan `details.startAt` & `details.endAt`.
Dicek di dalam transaksi dengan `pg_advisory_xact_lock` per toko + produk.
Diskon nonaktif/terhapus tidak dihitung, jadi menonaktifkan diskon yang bentrok selalu boleh.
MIN_PURCHASE boleh lebih dari satu yang aktif bersamaan.

## Error

| Status | Kapan |
|---|---|
| 400 | Validasi per field (`details`), produk tidak ditemukan (`productId`), nominal DIRECT ≥ harga (`value`), mengubah `type`/`storeId` |
| 403 | Store admin ke toko lain / belum punya toko |
| 404 | Diskon atau toko tidak ditemukan |
| 409 | Periode tumpang tindih |

## Perhitungan diskon (FEATURE 2 - SPRINT 4)

Satu sumber kebenaran: fungsi murni di `discount-engine.ts`, dipakai katalog, pratinjau checkout, dan
pembuatan order. Pemuatan data dari database ada di `discounts.checkout.service.ts`.

Diskon berlaku bila `deletedAt IS NULL`, `isActive`, `startAt <= now < endAt`, dan `storeId` = toko pesanan
(sama dengan status `active` di admin, lewat `statusWhere('active')`). Harga selalu dari `Product.price`.
Semua nilai Rupiah bulat; persen dibulatkan ke bawah; total tidak pernah negatif.

| Tipe | Rumus |
|---|---|
| DIRECT | potongan per unit = persen ? `floor(price * value / 100)` : `min(value, price)`; × `quantity` |
| BUY_X_GET_Y | unit gratis **termasuk** di `quantity`: `floor(q / (buyQty + freeQty)) * freeQty`; potongan = unit gratis × harga |
| MIN_PURCHASE | dasar = subtotal **setelah** diskon produk. Berlaku bila dasar ≥ `minPurchase`. Persen: `min(floor(dasar * value / 100), maxDiscount)`; nominal: `min(value, dasar)` |

- Per produk paling banyak satu diskon produk (DIRECT atau BUY_X_GET_Y), ditambah satu MIN_PURCHASE untuk pesanan.
- Beberapa MIN_PURCHASE memenuhi syarat → potongan terbesar; seri → `id` terkecil.
- Contoh beli 1 gratis 1: `quantity` 2 → `freeQuantity` 1, bayar 1. `quantity` 3 → gratis 1, bayar 2.

### Voucher (FEATURE 2 - SPRINT 4)

Paling banyak **satu voucher per order**, dihitung **setelah** diskon produk dan MIN_PURCHASE. Aturan admin: `../vouchers/README.md`.

| Scope | Dasar potongan | Masuk ke |
|---|---|---|
| `PRODUCT` | `lineTotal` produk voucher (wajib ada di keranjang) | `discountTotal` |
| `ORDER_TOTAL` | subtotal setelah diskon produk + MIN_PURCHASE | `discountTotal` |
| `SHIPPING` | `shippingCost` (harus > 0) | `shippingDiscount` |

Persen: `min(floor(dasar * value / 100), maxDiscount)`; nominal: `min(value, dasar)`. `minPurchase` voucher
dibandingkan dengan subtotal setelah diskon produk. Voucher yang tidak berlaku → 400 `details.userVoucherId`
dengan alasannya (mis. "Produk voucher tidak ada di keranjang").
Untuk mengecek tanpa error 400, pakai `POST /api/vouchers/validate` (`../vouchers/README.md`).

Voucher bisa dipakai bila `UserVoucher` milik user, `usedAt` kosong, `expiresAt > now`, vouchernya aktif,
belum dihapus, belum lewat `Voucher.expiresAt`, dan `storeId` null (semua toko) atau sama dengan toko pesanan.

## Diskon di katalog

`GET /api/products` (tiap item) dan `GET /api/products/:slug` menyertakan `discount` untuk toko terpilih:

```jsonc
"discount": null | {
  "id": "uuid", "name": "Promo Sayur",
  "type": "DIRECT",            // atau "BUY_X_GET_Y"
  "valueType": "PERCENTAGE",   // null untuk BUY_X_GET_Y
  "value": 10,                 // null untuk BUY_X_GET_Y
  "buyQty": null, "freeQty": null,
  "endAt": "2026-12-31T16:59:59.000Z",
  "finalPrice": 18000          // harga per unit setelah diskon; BUY_X_GET_Y = price
}
```

`price` tetap harga asli. Urutan `price_asc`/`price_desc` memakai harga asli. MIN_PURCHASE tidak ditampilkan per produk.

## Pratinjau checkout: `POST /api/discounts/apply`

Login wajib (semua role). **Tidak mengikat**: pembuatan order selalu menghitung ulang.

```jsonc
// request
{ "storeId": "uuid", "items": [{ "productId": "uuid", "quantity": 2 }], "shippingCost": 10000,
  "userVoucherId": "uuid" /* opsional: UserVoucher milik user login */ }
// 200
{ "data": {
  "items": [{ "productId": "uuid", "unitPrice": 50000, "quantity": 2, "freeQuantity": 0,
              "discountAmount": 10000, "lineTotal": 90000,
              "discount": { "discountId": "uuid", "userVoucherId": null, "kind": "DIRECT", "name": "Promo",
                            "amount": 10000, "productId": "uuid" } }],
  "subtotal": 100000, "itemDiscountTotal": 10000,
  "orderDiscount": null,
  "voucherDiscount": { "discountId": null, "userVoucherId": "uuid", "kind": "VOUCHER_SHIPPING",
                       "name": "Hemat Ongkir", "amount": 5000, "productId": null },
  "discountTotal": 10000,
  "shippingCost": 10000, "shippingDiscount": 5000, "total": 95000,
  "applied": [ /* semua potongan: item, pesanan, lalu voucher */ ]
} }
```

| Status | Kapan |
|---|---|
| 400 | Validasi body (`items` 1–50, `quantity` 1–125, tanpa duplikat, `shippingCost` ≥ 0); produk tidak ada/nonaktif (`details.items`); voucher tidak bisa dipakai / tidak berlaku (`details.userVoucherId`) |
| 401 | Belum login |
| 404 | Toko tidak ditemukan / nonaktif |

## Kontrak untuk Fitur 3 (checkout & order)

Panggil kedua fungsi ini **di dalam** `prisma.$transaction` pembuatan order:

```ts
import { calculateOrderDiscounts, recordOrderDiscounts } from '../discounts/discounts.checkout.service';

await prisma.$transaction(async (tx) => {
  // userId = pembeli (req.user.id); userVoucherId opsional dari pilihan pembeli.
  const calc = await calculateOrderDiscounts({ storeId, items, shippingCost, userId, userVoucherId }, tx);

  const order = await tx.order.create({
    data: {
      /* ...data alamat, kurir, pembayaran... */
      subtotal: calc.subtotal,
      discountTotal: calc.discountTotal,
      shippingCost: calc.shippingCost,
      shippingDiscount: calc.shippingDiscount,
      total: calc.total,
      items: {
        create: calc.items.map((i) => {
          const p = calc.products.find((x) => x.id === i.productId)!;
          return {
            productId: i.productId, productName: p.name, categoryId: p.categoryId,
            quantity: i.quantity, freeQuantity: i.freeQuantity, unitPrice: i.unitPrice,
            discountAmount: i.discountAmount, lineTotal: i.lineTotal,
          };
        }),
      },
    },
    select: { id: true, items: { select: { id: true, productId: true } } },
  });

  // Juga menandai voucher terpakai (usedAt, usedOrderId); 409 bila sudah dipakai order lain atau kedaluwarsa.
  await recordOrderDiscounts(tx, { orderId: order.id, calculation: calc, orderItems: order.items });
  // Stok: createStockJournals(calc.items.map((i) => ({ ..., quantity: i.quantity, reason: ORDER, orderId: order.id })), tx)
});
```

| Hasil `calculateOrderDiscounts` | Kolom |
|---|---|
| `subtotal`, `discountTotal`, `shippingCost`, `shippingDiscount`, `total` | `Order` |
| `items[].quantity`, `freeQuantity`, `unitPrice`, `discountAmount`, `lineTotal` | `OrderItem` |
| `products[].name`, `categoryId` | `OrderItem.productName`, `categoryId` (disalin) |
| `applied[]` | `OrderDiscount` (lewat `recordOrderDiscounts`; nama disalin, jadi riwayat tidak berubah bila diskon diubah/dihapus). Voucher: `discountId` null, `userVoucherId` terisi |
| `voucherDiscount` | Tidak perlu disimpan terpisah; sudah ada di `applied` dan `UserVoucher.usedOrderId` |

`calculateOrderDiscounts` melempar `AppError` 400 (produk duplikat / tidak aktif, `details.items`; voucher,
`details.userVoucherId`) dan 404 (toko). `recordOrderDiscounts` melempar 409 bila voucher sudah dipakai atau kedaluwarsa. `recordOrderDiscounts` wajib menerima `tx`. Diskon dibaca ulang di transaksi, jadi diskon yang
dinonaktifkan di antara pratinjau dan order tidak ikut terhitung.

### Checklist kesepakatan dengan pemilik Fitur 3

- [ ] BUY_X_GET_Y: unit gratis termasuk dalam `quantity` keranjang (bukan tambahan); stok berkurang sebesar `quantity`
- [ ] `Order.subtotal` = harga kotor; `discountTotal` = diskon produk + MIN_PURCHASE + voucher non-ongkir
- [ ] Fitur 3 menghitung ulang di transaksi order; angka dari klien/pratinjau tidak dipakai
- [ ] `shippingCost` dihitung Fitur 3 sebelum memanggil `calculateOrderDiscounts`
- [ ] Satu voucher per order; voucher ditandai terpakai di `recordOrderDiscounts` (jangan update `UserVoucher` sendiri)
- [ ] `Order.shippingDiscount` = `calc.shippingDiscount` (voucher SHIPPING); voucher lain masuk `discountTotal`
- [ ] Branch `feature/feature-3-cart-orders-isolated` masih memakai nama model lama (`prisma.products`, `cart_items`); perlu pindah ke schema `main` sebelum memakai fungsi ini
