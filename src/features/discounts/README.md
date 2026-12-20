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

## Catatan untuk Fitur 3 (order)

Belum diimplementasikan; ini kontrak yang disarankan.

- Diskon berlaku bila `deletedAt IS NULL`, `isActive`, `startAt <= now < endAt`, dan `storeId` = toko pesanan.
- **DIRECT**: potongan per unit = persen ? `floor(price * value / 100)` : `min(value, price)`.
  (Harga produk bisa turun setelah diskon dibuat, jadi tetap pakai `min`.)
- **BUY_X_GET_Y**: untuk jumlah `q`, unit gratis = `floor(q / (buyQty + freeQty)) * freeQty`.
- **MIN_PURCHASE**: berlaku bila subtotal (setelah diskon produk) ≥ `minPurchase`.
  Potongan = persen ? `min(floor(subtotal * value / 100), maxDiscount)` : `value`.
  Bila beberapa memenuhi syarat, pilih potongan terbesar.
- Simpan hasilnya di `OrderDiscount` (`discountId`, `name`, `amount`). Nama disalin, jadi perubahan
  atau penghapusan diskon tidak mengubah riwayat pesanan.
