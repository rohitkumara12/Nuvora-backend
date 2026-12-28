# Voucher (admin)

Voucher dikelola di `/api/admin/vouchers`. Tabel `vouchers` (model `Voucher`). Voucher yang dimiliki pembeli
ada di `user_vouchers` (model `UserVoucher`, berisi `code` dan `expiresAt` per user). Proses membagikan
voucher ke user (referral, hadiah) **belum** dibuat. Fitur itu memakai `computeUserVoucherExpiry`.

> Migrasi `20261220090000_add_voucher_expires_at` menambah kolom `vouchers.expires_at`.
> Setelah pull: `npx prisma migrate deploy && npx prisma generate`.

## Scope toko

| Aktor | Membaca | Menulis |
|---|---|---|
| Super admin | Semua voucher, termasuk global; `?storeId=` opsional sebagai filter | `storeId` opsional; kosong/`null` = **semua toko** (global) |
| Store admin | Hanya voucher tokonya (voucher global tidak tampil); `?storeId=` toko lain → 403 | Selalu tokonya; `storeId: null` → 403; toko lain → 403 |
| Store admin tanpa toko | 403 | 403 |

Voucher global atau voucher toko lain lewat `/:id` untuk store admin → **404**.

## Endpoint

| Method | Path | Sukses | Catatan |
|---|---|---|---|
| GET | `/` | 200 `{items, meta}` | `page, limit, storeId, search` (nama voucher/produk), `scope`, `status` |
| GET | `/:id` | 200 `{data}` | |
| POST | `/` | 201 `{message, data}` | Body: aturan di bawah + `storeId` |
| PATCH | `/:id` | 200 `{message, data}` | Semua opsional; `null` = kosongkan. `scope` & `storeId` tidak bisa diubah (400). Data gabungan divalidasi ulang |
| DELETE | `/:id` | 200 `{message, data:{id,name,issuedCount}}` | Soft delete (`deletedAt`, `isActive=false`). Voucher yang sudah dibagikan tidak bisa dipakai lagi |

`data` = kolom voucher + `store {id,name} | null` (null = semua toko), `product {id,name,slug,price} | null`,
`status`, `createdBy` (nama/email), `issuedCount` (jumlah `UserVoucher`).

## Aturan

| Field | Aturan |
|---|---|
| `scope` | `PRODUCT` (satu produk), `ORDER_TOTAL` (total belanja), `SHIPPING` (ongkos kirim) |
| `name` | 3–100 karakter |
| `description` | opsional, ≤ 500 |
| `productId` | wajib untuk `PRODUCT`; dibuang untuk scope lain |
| `valueType` / `value` | persen 1–100, nominal 1–100.000.000. `PRODUCT` nominal harus < harga produk |
| `maxDiscount` | **wajib** untuk persen, harus kosong untuk nominal |
| `minPurchase` | opsional; dibandingkan dengan subtotal setelah diskon produk |
| `trigger` | `MANUAL` (default), `REFERRAL`, `MIN_PURCHASE_REWARD` (wajib `triggerMinPurchase`), `ORDER_COUNT_REWARD` (wajib `triggerOrderCount` 1–1000) |
| `validDays` | 1–365: masa berlaku setelah voucher diterima user |
| `expiresAt` | opsional, ISO 8601 berzona waktu, harus di masa depan saat dibuat/diubah |
| `isActive` | default `true` |

Field yang tidak relevan untuk scope, nilai, atau pemicunya disimpan `null`.

## Status (waktu server)

| status | Kondisi |
|---|---|
| `expired` | `expiresAt <= now` (walau nonaktif) |
| `inactive` | `isActive = false`, belum kedaluwarsa |
| `active` | `isActive = true`, belum kedaluwarsa |

## Kedaluwarsa voucher milik user

`UserVoucher.expiresAt = min(issuedAt + validDays, voucher.expiresAt)`. Lihat `computeUserVoucherExpiry`.

## Pemakaian di checkout

Dihitung oleh mesin diskon. Lihat `../discounts/README.md` bagian voucher. Urutan: diskon produk → MIN_PURCHASE → voucher.
Satu voucher per order.

## Error

| Status | Kapan |
|---|---|
| 400 | Validasi per field (`details`), produk tidak ditemukan, nominal ≥ harga produk, mengubah `scope`/`storeId` |
| 403 | Store admin membuat voucher global / ke toko lain / belum punya toko |
| 404 | Voucher atau toko tidak ditemukan |
