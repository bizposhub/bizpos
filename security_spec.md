# BizPOS Security Specification

## Data Invariants
1. **Isolasi Antarusaha**: Seluruh data katalog, kategori, produk, pesanan, anggota tim, meja QR, dan log stok berada di bawah `/businesses/{businessId}/...` dan hanya dapat diakses anggota aktif usaha tersebut (kecuali katalog publik aktif untuk pelanggan).
2. **RBAC Berbasis Dokumen Tepercaya**: Peran (`owner`, `kasir`, `staf`) dibaca dari `/businesses/{businessId}/members/{uid}`. Pengguna tidak dapat mengangkat peran sendiri.
3. **Pelacakan Publik Tanpa PII**: Pelanggan melacak status pesanan via `/publicOrders/{trackingCode}` tanpa akses baca/list ke koleksi pesanan internal usaha.
4. **Status Pembayaran Terpisah**: Pesanan pelanggan QR selalu dibuat dengan `orderStatus == 'baru'` dan `paymentStatus == 'belum_dibayar'`, termasuk saat memilih metode non-tunai.
5. **Anti-Transaksi Ganda**: `orderId` sama dengan `idempotencyKey` dan pembuatan pesanan dijalankan secara atomik via transaksi.
6. **Perubahan Harga & Pembatalan Terkontrol**: Hanya `owner` yang dapat mengubah harga produk. Kasir hanya dapat memperbarui stok transaksi dan membatalkan pesanan bila diizinkan owner (`allowCashierCancel`).
7. **Undangan Staf Terikat Email**: Penerimaan undangan staf memvalidasi dokumen `/invites/{businessId}__{emailKey}` berstatus `pending` yang cocok dengan email terverifikasi dan peran yang diberikan, lalu mengubah status menjadi `accepted` secara atomik.

## Ringkasan Skenario Penolakan ("Dirty Dozen")
1. Pelanggan membuat pesanan `qr_catalog` dengan `paymentStatus: 'dibayar'` -> Ditolak.
2. Pelanggan membuat pesanan `qr_catalog` dengan `orderStatus: 'selesai'` -> Ditolak.
3. Pengguna tidak terdaftar membaca `/businesses/{id}/orders` -> Ditolak.
4. Anggota Usaha A membaca/mengubah produk Usaha B -> Ditolak.
5. Kasir mencoba mengubah `price` pada produk -> Ditolak.
6. Staf mencoba mengubah `paymentStatus` menjadi `dibayar` -> Ditolak.
7. Pengguna biasa membuat dokumen `/members/{uid}` tanpa undangan `pending` valid -> Ditolak.
8. Pengguna dengan `email_verified: false` mencoba menulis ke koleksi usaha -> Ditolak.
9. Shadow update dengan field tambahan liar (mis. `isAdmin: true`) -> Ditolak oleh `hasOnly`.
10. ID dokumen tidak valid (> 128 karakter atau berisi karakter ilegal) -> Ditolak oleh `isValidId`.
11. Pemalsuan `total != subtotal + taxAmount` pada pesanan -> Ditolak.
12. Pengubahan `createdAt` atau `ownerUid` setelah dokumen dibuat -> Ditolak.
