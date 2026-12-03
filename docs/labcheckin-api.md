# Dokumentasi API LabCheckIn

LabCheckIn menggunakan **REST API** mandiri berbasis HTTP dengan format **JSON**. Gunakan HTTPS di produksi. Rute presensi memakai awalan `/api/v1`. Registrasi perangkat dan peninjauan izin memakai awalan `/api`. [Kontrak izin dan notifikasi push](push-notifications.md)

| Lingkungan | Base URL                                                               |
| ---------- | ---------------------------------------------------------------------- |
| Lokal      | `http://127.0.0.1:3000`                                                |
| Produksi   | `https://api.example.com` sebagai contoh. Ganti dengan domain API tim. |

## Autentikasi

Setelah pengguna masuk melalui Firebase Auth, ambil ID token dengan `user.getIdToken()`. Kirim header `Authorization: Bearer <firebase-id-token>` untuk setiap permintaan ke rute yang memerlukan autentikasi. API mengambil UID dari token yang telah diverifikasi. [Dokumentasi Firebase ID token](https://firebase.google.com/docs/auth/admin/verify-id-tokens)

Transport Expo memberi batas total 10 detik dan menerima sinyal pembatalan dari pemanggil presensi. Setelah respons `401`, transport memperbarui token dan mengirim ulang paling banyak satu kali selama pengguna Firebase yang sama masih aktif. Jika hasil check-in belum dapat dikonfirmasi karena respons terputus, tenggat habis, atau respons sukses tidak memenuhi kontrak, aplikasi meminta praktikan memeriksa riwayat sebelum mencoba kembali.

## Endpoint yang tersedia

### GET /health

Rute publik untuk memeriksa apakah proses API merespons. Permintaan dapat dikirim langsung tanpa isi atau token.

**Respons `200 OK`**

```json
{ "status": "ok" }
```

### GET /api/v1/auth/me

Mengembalikan UID pengguna yang sudah terautentikasi. Permintaan hanya memerlukan header `Authorization`.

**Respons `200 OK`**

```json
{ "ok": true, "data": { "uid": "firebase-uid" } }
```

### POST /api/v1/attendance/qr/issue

Menerbitkan QR untuk Asprak yang saat ini ditugaskan pada kelas sesi. Sesi dan kelas harus aktif, dengan status sesi `open`.

**Permintaan** dengan header `Authorization` dan `Content-Type: application/json`. Isi JSON hanya memuat `sessionId` bertipe `string`, sesuai ID dokumen sesi di Firestore.

```json
{ "sessionId": "session123" }
```

**Respons `200 OK`**

```json
{
  "sessionId": "session123",
  "qrPayload": "{\"v\":1,\"sessionId\":\"session123\",\"token\":\"<token-acak>\"}",
  "expiresAt": "2026-11-20T10:15:00.000Z",
  "validForMs": 900000
}
```

Gunakan `qrPayload` langsung sebagai teks QR. Isinya adalah versi payload `v`, ID sesi, dan token. `expiresAt` memakai format ISO 8601 dalam UTC. QR baru berlaku 15 menit berdasarkan waktu Firestore. Penerbitan ulang pada sesi yang masih terbuka memakai token aktif dan mengembalikan sisa waktu melalui `validForMs`, sama seperti pemulihan. Pemulihan tidak menerbitkan token baru dan mengembalikan `204` jika tidak ada token aktif. Untuk respons penerbitan lama tanpa `validForMs`, aplikasi memerlukan header HTTP `Date` yang valid. Sesi yang ditutup menolak validasi meskipun waktu kedaluwarsa QR belum tercapai. Hindari mencatat `qrPayload` ke log.

### POST /api/v1/attendance/qr/validate

Memeriksa QR dan kelayakan mahasiswa dalam satu transaksi baca saja di Firestore. QR harus cocok dengan sesi yang diminta, sesuai dengan token aktif, dan belum kedaluwarsa menurut waktu server Firestore.

API menggunakan UID dari Firebase Auth. Profil pengguna harus memiliki `role` dan `requestedRole` bernilai `student`. Sesi dan kelas harus ada dan aktif, dan sesi harus berstatus `open`. Keanggotaan `memberships/{classId}_{studentId}` harus aktif serta cocok dengan UID dan kelas.

**Permintaan** dengan header `Authorization` dan `Content-Type: application/json`. Kirim tepat dua properti bertipe `string`. Ambil `sessionId` dari halaman presensi dan kirim teks mentah hasil pemindaian kamera sebagai `qrPayload`.

```json
{
  "sessionId": "session123",
  "qrPayload": "{\"v\":1,\"sessionId\":\"session123\",\"token\":\"<token-acak>\"}"
}
```

**Respons `200 OK`** dengan header `Cache-Control: no-store`.

```json
{ "ok": true, "data": { "sessionId": "session123", "qrVerified": true } }
```

`qrVerified: true` mengonfirmasi kredensial QR dan kelayakan mahasiswa untuk sesi tersebut. Validasi lokasi dan pencatatan presensi merupakan bagian dari alur check-in.

### POST /api/v1/attendance/check-in

**Permintaan** dengan header `Authorization` dan `Content-Type: application/json`. Kirim ID sesi dari halaman presensi, teks QR asli dari kamera, dan lokasi perangkat. Semua angka lokasi pada contoh hanya menunjukkan format permintaan.

```json
{
  "sessionId": "session123",
  "qrPayload": "{\"v\":1,\"sessionId\":\"session123\",\"token\":\"<token-acak>\"}",
  "location": { "latitude": 0, "longitude": 0, "accuracyMeters": 12.5, "capturedAt": 1796097600000 }
}
```

API mengambil UID mahasiswa dari Firebase Auth dan memeriksa QR, sesi, kelas, serta keanggotaan. Express memakai `sessions.labId` untuk membaca dokumen laboratorium aktif. API menghitung jarak ke `geoPoint` dan membandingkannya dengan `radiusMeters`. Tautan atau konfigurasi lab yang tidak valid menghasilkan `503 SERVICE_UNAVAILABLE`.

Expo mengirim `capturedAt` dari pengambilan lokasi perangkat dalam milidetik Unix. Express memeriksa usia dan selisih waktu ke depan untuk fix bertimestamp, serta akurasi untuk semua fix yang diterima. Nilai bawaan yang didokumentasikan adalah 60 detik, 10 detik, dan 50 meter. `422 LOCATION_UNAVAILABLE` meminta praktikan mengambil lokasi baru. Posisi valid di luar radius menghasilkan `403 OUTSIDE_GEOFENCE`.

**Respons `200 OK`** dengan header `Cache-Control: no-store`. API mengembalikan `checkedInAt` dari catatan presensi yang tersimpan dalam format ISO 8601 UTC.

```json
{
  "ok": true,
  "data": {
    "sessionId": "session123",
    "status": "present",
    "checkedInAt": "2026-11-20T12:00:00.000Z",
    "attendanceStatus": "on_time",
    "lateMinutes": 0,
    "fineId": null
  }
}
```

### Pembuatan, pembukaan dan perubahan jadwal sesi

Coordinator membuat sesi melalui `POST /api/v1/sessions` dengan bearer Firebase dan JSON `{ classId, labId, title, timeZone, startsAt, endsAt, requestId }`. Waktu awal dan akhir memakai UTC ISO 8601 dengan milidetik. Express memeriksa kelas dan lab, menyalin kebijakan presensi, serta memeriksa bentrok dan menyimpan sesi dalam satu transaksi. Respons sukses adalah `200 { ok: true, data: { sessionId } }`. Saat hasil belum diketahui, ulangi dengan data dan ID permintaan yang sama. Expo menyimpan ID sebelum mengirim, dan Express mengembalikan ID sesi yang sama untuk pengulangan tersebut. Bentrok jadwal menghasilkan `409 CONFLICT`.

Asprak yang ditugaskan membuka sesi melalui `POST /api/v1/sessions/:sessionId/open` dengan `{}`. Asprak mengusulkan perubahan waktu dan/atau ruang sesi yang belum dibuka melalui `PATCH /api/v1/sessions/:sessionId/schedule`, dengan field `labId`, `startsAt`, dan/atau `endsAt`; permintaan disimpan berstatus `pending`, belum mengubah sesi. Coordinator membaca permintaan melalui `GET /api/v1/sessions/schedule-requests` lalu menyetujui atau menolak lewat `POST /api/v1/sessions/schedule-requests/:requestId/decision` dengan `{ "decision": "approved" }` atau `{ "decision": "rejected" }`. Saat disetujui, Express memvalidasi ulang ruang dan bentrok jadwal secara transaksional lalu mengirim event notifikasi. Membuka sesi tetap kewenangan Asprak; penutupan sesi memakai alur Firestore yang sudah ada. [Kontrak notifikasi](push-notifications.md#events-routing-and-delivery)

Asprak yang saat ini ditugaskan dapat memuat ulang status melalui `GET /api/v1/sessions/:sessionId/schedule`. Respons mengutamakan permintaan yang masih menunggu, lalu keputusan terakhir jika ada. `stale` menandai permintaan yang kehilangan prasyarat dan tetap menunggu keputusan Aslab.

Aslab dapat menonaktifkan laboratorium yang tertaut ke sesi. Pembukaan sesi, operasi QR, dan check-in memerlukan lab aktif dengan geofence valid. Asprak menutup sesi secara manual. Waktu selesai terjadwal tidak menutup sesi, dan keterlambatan dihitung dari waktu mulai terjadwal dengan masa toleransi sesi.

Saat Aslab menghapus lab yang memenuhi syarat, API juga menghapus permintaan jadwal yang masih menunggu dan mengusulkan lab itu. Permintaan yang sudah diputuskan tetap tersimpan. Penghapusan ditolak jika kelas, sesi, denda, atau transaksi pembayaran masih merujuk ke lab.

Pembuatan serta pengubahan kelas dan lab oleh Aslab menggunakan `POST /api/v1/classes`, `PATCH /api/v1/classes/:classId`, `POST /api/v1/laboratories`, dan `PATCH /api/v1/laboratories/:labId`. Impor kelas memanggil endpoint pembuatan yang sama per baris. Express menolak kode kelas atau geotag yang sudah dipakai oleh record aktif dengan `409 CONFLICT`.

### Pembayaran denda

| Rute | Isi atau parameter | Hasil |
| --- | --- | --- |
| `POST /api/v1/payments/create-transaction` | Bearer Firebase, JSON `{ fineId }` | `200` dengan `{ ok: true, data: { orderId, fineId, amount, snapToken, redirectUrl, status: "pending" } }` |
| `GET /api/v1/payments/:orderId/status` | Bearer Firebase milik praktikan pemilik order | `200` dengan `{ ok: true, data: { orderId, fineId, status, paidAt } }`. Status order adalah `pending`, `success`, atau `failed`. |
| `POST /api/v1/payments/midtrans-webhook` | Callback dari Midtrans yang diverifikasi oleh Express | `200` dengan `{ ok: true }` setelah penanganan yang berhasil. |

`amount` adalah bilangan bulat dalam IDR. Aplikasi memakai status dari Express dan Firestore sebagai dasar konfirmasi pembayaran. Handler webhook mencocokkan jumlah pembayaran dan memverifikasi status ke Midtrans.

Jika checkout sebelumnya masih mungkin dibayar, Express dapat mengembalikan `409 PAYMENT_PENDING` saat membuat checkout pengganti. Aplikasi memuat ulang status pembayaran yang sudah dikenal. Jika ada dua pembayaran sukses untuk denda yang sama, Express mempertahankan pembayaran sukses pertama dan menandai transaksi duplikat untuk rekonsiliasi.

### Akses Firestore melalui API

- `DELETE /api/v1/laboratories/:labId` menghapus lab untuk Aslab setelah memeriksa referensi kelas, sesi, denda, dan pembayaran. Respons `204` berarti lab sudah tidak ada, dan `409` berarti lab masih dirujuk.
- `GET /api/v1/sessions/:sessionId/historical-class` mengembalikan nama, mata kuliah, dan kode kelas untuk Praktikan pemilik partisipasi sesi tersebut.
- `GET /api/v1/payments/history?count=20` memberi riwayat milik Praktikan. Parameter `after` menerima ID transaksi terakhir dari halaman sebelumnya. Riwayat memuat halaman lama sesuai permintaan dan memperbarui halaman pertama saat layar aktif. `GET /api/v1/payments/:orderId/snapshot` membaca status yang sudah tersimpan tanpa memanggil Midtrans.
- `GET /api/v1/payments/coordinator-report?start=…&end=…` memberi rekap Aslab untuk rentang waktu ISO UTC berdasarkan tanggal transaksi dibuat. Proyeksi Aslab mencakup `duplicateSettlementOf` dan `reconciliationStatus`, tanpa token Snap atau tautan checkout. Rekap menggabungkan proyeksi ini dengan `paymentReconciliationRequired` pada denda untuk menampilkan filter rekonsiliasi dalam periode terpilih.

## Respons galat

Gunakan status HTTP dan `error.code` untuk menentukan tindakan di aplikasi.

```json
{
  "ok": false,
  "error": {
    "code": "SESSION_CLOSED",
    "message": "The session is closed."
  }
}
```

| HTTP | `error.code`                                          | Arti                                                                                                              |
| ---- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 400  | `INVALID_JSON`, `INVALID_REQUEST`, `VALIDATION_ERROR` | JSON, isi permintaan, atau `sessionId` tidak valid.                                                               |
| 400  | `QR_INVALID`                                          | QR tidak valid, sudah digantikan, atau tidak cocok dengan token aktif.                                            |
| 400  | `QR_SESSION_MISMATCH`                                 | QR berasal dari sesi lain.                                                                                        |
| 401  | `UNAUTHENTICATED`                                     | ID token tidak dikirim atau ditolak.                                                                              |
| 403  | `FORBIDDEN`                                           | Pengguna tidak berwenang menerbitkan QR atau profilnya tidak memenuhi syarat sebagai mahasiswa untuk validasi QR. |
| 403  | `NOT_ENROLLED`                                        | Keanggotaan kelas tidak ditemukan, tidak aktif, atau tidak cocok dengan UID dan kelas.                           |
| 403  | `OUTSIDE_GEOFENCE`                                    | Posisi perangkat berada di luar radius lab.                                                                        |
| 404  | `NOT_FOUND`                                           | Rute, sesi, atau kelas tidak ditemukan.                                                                           |
| 409  | `SESSION_NOT_OPEN`, `SESSION_CLOSED`                  | Sesi belum dibuka atau sudah ditutup.                                                                             |
| 409  | `SESSION_ARCHIVED`, `CLASS_ARCHIVED`                  | Sesi atau kelas tidak aktif.                                                                                      |
| 409  | `ALREADY_CHECKED_IN`, `PARTICIPATION_CONFLICT`        | Presensi sudah tercatat atau status partisipasi menghalangi check-in.                                               |
| 410  | `QR_EXPIRED`                                          | Masa berlaku QR telah habis.                                                                                      |
| 413  | `PAYLOAD_TOO_LARGE`                                   | Isi JSON melebihi 16 KiB.                                                                                         |
| 415  | `UNSUPPORTED_MEDIA_TYPE`, `UNSUPPORTED_ENCODING`      | Tipe konten atau encoding tidak didukung.                                                                         |
| 422  | `LOCATION_UNAVAILABLE`                                | Waktu pengambilan lokasi hilang saat diwajibkan, lokasi terlalu lama, waktu perangkat terlalu maju, atau akurasi tidak memenuhi batas. |
| 429  | `RATE_LIMITED`                                        | Batas permintaan tercapai. Periksa header `Retry-After`.                                                          |
| 500  | `INTERNAL_ERROR`                                      | Terjadi galat pada server, misalnya referensi kelas pada dokumen sesi tidak valid.                                 |
| 503  | `SERVICE_UNAVAILABLE`                                 | Verifikasi Firebase Auth, verifikasi lokasi check-in, atau konfirmasi waktu presensi sedang tidak tersedia.       |

Rute `/api/v1` dibatasi 120 permintaan per menit per IP yang dilihat API.

## Contoh Expo dengan TypeScript

Panggil fungsi ini setelah asisten masuk dan membuka sesi. Tampilkan QR dari `qrPayload` setelah respons sukses. [Panduan Firebase di Expo](https://docs.expo.dev/guides/using-firebase/)

```ts
import type { User } from "firebase/auth";

type ResponsQr = { sessionId: string; qrPayload: string; expiresAt: string; validForMs: number };

async function terbitkanQr(
  baseUrl: string,
  user: User,
  sessionId: string,
): Promise<ResponsQr> {
  const idToken = await user.getIdToken();
  const response = await fetch(`${baseUrl}/api/v1/attendance/qr/issue`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${idToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ sessionId }),
  });

  const hasil = await response.json().catch(() => null);
  if (!response.ok || !hasil) {
    throw new Error(hasil?.error?.code ?? `HTTP_${response.status}`);
  }
  return hasil as ResponsQr;
}
```

## Status integrasi

- Verifikasi bahwa sesi yang masih digunakan memiliki `labId` yang telah dikonfirmasi. Setelah semua klien yang didukung membuat sesi lewat API dan mengirim `capturedAt`, koordinasikan penutupan pembuatan sesi langsung di Firestore dan pengaktifan `CHECK_IN_REQUIRE_CAPTURED_AT`.
- CORS belum dikonfigurasi. Expo Web yang dihosting pada origin berbeda memerlukan konfigurasi CORS. [Dokumentasi CORS Express](https://expressjs.com/en/resources/middleware/cors/)

### Kebijakan partisipasi untuk check-in

Check-in memakai satu dokumen di `sessions/{sessionId}/participations/{studentId}`, dengan ID mahasiswa dari Firebase Auth. Hasil berikut berlaku setelah verifikasi lokasi lolos.

| Dokumen partisipasi saat check-in                         | Hasil                                                                                                                                        |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Dokumen belum ada                                         | Buat dokumen `kind: "attendance"` secara transaksional.                                                                                      |
| Izin berstatus `rejected`, kehadiran belum tercatat, dan tanpa pengecualian denda atau status `excused_absence` | Tambahkan `attendanceCreatedAt`, `attendanceUpdatedAt`, dan `attendanceCheckedInAt` ke dokumen izin yang sama. Riwayat izin tetap tersimpan. |
| Kehadiran sudah tercatat, termasuk pada izin yang ditolak | `409 ALREADY_CHECKED_IN`.                                                                                                                    |
| Izin masih menunggu, disetujui, atau tidak memenuhi ketentuan untuk presensi setelah ditolak | `409 PARTICIPATION_CONFLICT`. |

### Aturan penulisan presensi

Aturan pada repositori mengizinkan praktikan membuat pengajuan izin yang valid melalui Firestore dan membaca partisipasi sesuai peran. Presensi, tambahan stempel presensi pada izin ditolak, dan keputusan izin memakai API. Tautan presensi lama untuk praktikan menuju pemindai QR. Periksa versi aturan yang terpasang sebelum rilis dan cocokkan dengan versi klien yang masih didukung. [Kontrak izin dan notifikasi push](push-notifications.md)
