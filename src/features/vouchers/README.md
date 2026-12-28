# Voucher

Voucher dikelola di `/api/admin/vouchers`. Tabel `vouchers` (model `Voucher`). Voucher yang dimiliki pembeli
ada di `user_vouchers` (model `UserVoucher`, berisi `code` dan `expiresAt` per user). Voucher terbit otomatis
menurut pemicunya, lihat [Penerbitan otomatis](#penerbitan-otomatis-feature-2---sprint-5).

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

## Penerbitan otomatis (FEATURE 2 - SPRINT 5)

Voucher di halaman admin berfungsi sebagai template. Hanya template aktif (status `active`) yang terbit, dan
setiap template yang cocok menerbitkan satu voucher. Tanpa template aktif tidak ada voucher yang terbit.

| `trigger` | Terbit saat | Syarat |
|---|---|---|
| `MIN_PURCHASE_REWARD` | Pesanan `CONFIRMED` | `subtotal - discountTotal >= triggerMinPurchase` (tanpa ongkir) |
| `ORDER_COUNT_REWARD` | Pesanan `CONFIRMED` | Jumlah pesanan selesai user kelipatan `triggerOrderCount` (N=3 → ke-3, 6, 9, ...) |
| `REFERRAL` | Registrasi dengan kode referral | Untuk user baru, bukan pemilik kode |
| `MANUAL` | Tidak otomatis | - |

- Template per toko hanya berlaku untuk pesanan di toko itu, dan N dihitung dari pesanan selesai di toko itu.
  Template global menghitung pesanan di semua toko. Referral menerbitkan semua template aktif.
- Penerbitan ada di transaksi yang sama dengan perubahan status. Satu template terbit sekali per pesanan (`sourceOrderId`).
- `prisma/seed.ts` menyediakan tiga template global awal (termasuk gratis ongkir N=3).

### Kontrak untuk Fitur 1 (registrasi)

Panggil di dalam `prisma.$transaction` pembuatan user, untuk registrasi email maupun Google:

```ts
import { generateReferralCode } from '../../utils/referral-code';
import { applyReferral } from '../vouchers/referral.service';

const user = await tx.user.create({ data: { email, referralCode: generateReferralCode() /* ... */ } });
await applyReferral(tx, { userId: user.id, referralCode: body.referralCode }); // kode kosong = dilewati
```

400 `details.referralCode` bila kode tidak dikenal; user ikut batal dibuat. Spasi dan huruf kecil dirapikan otomatis.

### Kontrak untuk Fitur 3 (konfirmasi pesanan)

Konfirmasi oleh user maupun otomatis wajib lewat `changeOrderStatus`:

```ts
import { changeOrderStatus } from '../order/order.service';

// changedById: id user, atau null untuk konfirmasi otomatis
await changeOrderStatus(tx, { order, nextStatus: OrderStatus.CONFIRMED, changedById: user.id });
```

Jangan mengubah `status` langsung dengan `order.update`: voucher tidak terbit dan pesanan tidak masuk laporan
penjualan (`confirmedAt` kosong). 409 bila status baru saja diubah request lain.

Voucher yang sudah dipakai **belum** dikembalikan saat pesanan dibatalkan.

## API user: `/api/vouchers` (login wajib)

| Method | Path | Sukses | Catatan |
|---|---|---|---|
| GET | `/` | 200 `{items, meta}` | `page, limit, status, scope, sortBy` (`createdAt`/`expiresAt`), `order` |
| POST | `/validate` | 200 `{data}` | Body sama dengan `POST /api/discounts/apply`, `userVoucherId` wajib |

| status | Kondisi |
|---|---|
| `used` | `usedAt` terisi |
| `expired` | belum dipakai, `UserVoucher.expiresAt` atau `Voucher.expiresAt` sudah lewat |
| `inactive` | belum dipakai, template dinonaktifkan atau dihapus admin |
| `available` | selain di atas |

`/validate` mengembalikan `{ valid: true, reason: null, voucherDiscount, discountTotal, shippingDiscount, total }`
atau `{ valid: false, reason }`. Alasan: tidak ditemukan (termasuk milik user lain), sudah dipakai, kedaluwarsa,
tidak aktif, tidak berlaku di toko ini, minimal belanja kurang, produk tidak di keranjang, atau tidak ada ongkir.
Toko atau produk yang bermasalah tetap 4xx. Tidak mengikat: voucher baru ditandai terpakai di `recordOrderDiscounts`.

## Error

| Status | Kapan |
|---|---|
| 400 | Validasi per field (`details`), produk tidak ditemukan, nominal ≥ harga produk, mengubah `scope`/`storeId` |
| 403 | Store admin membuat voucher global / ke toko lain / belum punya toko |
| 404 | Voucher atau toko tidak ditemukan |
