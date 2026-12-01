# Panduan Step-by-Step Database Seeder — LabCheckIn

Folder ini berisi skrip seeder otomatis untuk mengisi **Firebase Authentication** dan **Cloud Firestore** dengan data dummy lengkap sesuai skema **LabCheckIn (Sprint 4)**. Cocok untuk pengembangan lokal, UAT, maupun reproduksi oleh assessor/penguji pada database baru.

## Isi Folder

- `seed.mjs` — Skrip utama seeder (tanpa dependency tambahan; memakai `node:crypto` & `fetch` bawaan Node.js).
- `seed-data.mjs` — Kumpulan data dummy deterministik (timestamp sesi otomatis mengikuti waktu saat seeder dijalankan).
- `README.md` — Panduan ini.

> **Idempotent:** Semua dokumen memakai ID tetap (`seed-*`), sehingga aman dijalankan berkali-kali tanpa menimbulkan data duplikat.

---

## Prasyarat

- **Node.js** versi 20+ dan **npm** sudah terpasang (`npm install` di root proyek sudah dijalankan).
- Untuk **Jalur A (Firebase Emulator lokal):** **Java (JDK 11+)** terpasang di komputer.
- Untuk **Jalur B (Firebase Project asli):** akses **Firebase Console** (role *Owner* atau *Editor*) untuk mengunduh **Service Account JSON**.

---

## Step 1 — Cek Preview Data (Dry Run)

Sebelum menulis ke database mana pun, pastikan skrip berjalan normal:

```bash
npm run seed:dry-run
```

Jika berhasil, terminal akan menampilkan ringkasan jumlah dokumen (`users: 7`, `laboratories: 3`, `classes: 2`, `memberships: 5`, `sessions: 5`, `participations: 5`, `fines: 2`, `paymentTransactions: 1`) beserta daftar akun demo.

---

## Step 2 — Pilih Jalur Eksekusi Seeder

### Jalur A — Isi Firebase Emulator Lokal *(Tanpa Kredensial / Paling Cepat untuk Uji Lokal)*

1. **Terminal 1** — Jalankan Firebase Auth & Firestore Emulator:
   ```bash
   npx firebase emulators:start --project demo-labcheckin-test --only auth,firestore
   ```
   Tunggu sampai muncul pesan `All emulators ready!`.
2. **Terminal 2** — Jalankan seeder ke emulator:
   ```bash
   npm run seed:emulator
   ```
3. **Verifikasi** — Buka Emulator UI di browser (`http://127.0.0.1:4000`) untuk melihat akun Auth dan seluruh koleksi Firestore yang sudah terisi.

*(Default host emulator: `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`, `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`.)*

---

### Jalur B — Isi Firebase Project Asli / Staging *(Untuk Demo HP & Assessor)*

1. **Aktifkan layanan di Firebase Console** pada project tujuan:
   - **Authentication → Sign-in method** → aktifkan **Email/Password**.
   - **Firestore Database** → buat database *(Production mode)*.
2. **Deploy aturan keamanan & indeks Firestore** dari root proyek:
   ```bash
   npx firebase login
   npx firebase deploy --only firestore:rules,firestore:indexes --project <firebase-project-id>
   ```
3. **Unduh Service Account Key:**
   - Buka **Firebase Console → Project Settings → Service accounts → Generate new private key**.
   - Simpan file JSON tersebut di root proyek dengan nama `serviceAccountKey.json`.
   - File `serviceAccountKey.json` dan `*-firebase-adminsdk-*.json` sudah terdaftar di `.gitignore` — **jangan pernah meng-commit file ini ke Git**.
4. **Daftarkan path key di `.env.local`** (di root proyek):
   ```env
   GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json
   ```
   *(Alternatif tanpa file: set environment variable `FIREBASE_SERVICE_ACCOUNT_JSON` berisi string JSON service account.)*
5. **Jalankan seeder:**
   ```bash
   npm run seed
   ```
6. **Verifikasi** — Terminal akan menampilkan `Seed completed successfully!`. Cek **Firebase Console → Authentication** (7 akun demo) dan **Firestore Database** (seluruh koleksi terisi).

---

## Step 3 — Uji Login dengan Akun Demo

Password untuk **semua akun demo**: `Password123!`

| Role | Email | NIM | Nama | Skenario yang Bisa Langsung Diuji |
| :--- | :--- | :--- | :--- | :--- |
| **Coordinator (Aslab)** | `koordinator@labcheckin.test` | `24060122140001` | Dr. Ardiansyah Pratama | Dashboard overview, kelola lab/geotag, kelas, approval asisten pending, rekap keuangan denda |
| **Assistant (Asprak 1)** | `asprak1@labcheckin.test` | `24060122140011` | Budi Santoso | Pemilik `PPK Kelas A`, punya sesi `open` (tampilkan QR presensi) & izin `pending` siap ditinjau |
| **Assistant (Asprak 2)** | `asprak2@labcheckin.test` | `24060122140012` | Citra Dewi Lestari | Pemilik `Jarkom Kelas B` |
| **Pending Assistant** | `asprak.pending@labcheckin.test` | `24060122140013` | Dimas Arya Nugraha | Akun pendaftar asisten yang menunggu persetujuan Koordinator |
| **Student 1** | `praktikan1@labcheckin.test` | `24060123140101` | Aulia Rahmawati | Bisa langsung scan QR sesi `open`, punya riwayat hadir & denda lunas (`paid`) |
| **Student 2** | `praktikan2@labcheckin.test` | `24060123140102` | Fajar Hidayatullah | Punya denda belum dibayar (`unpaid`, Rp10.000) untuk tes halaman **Pembayaran / Midtrans** |
| **Student 3** | `praktikan3@labcheckin.test` | `24060123140103` | Nadia Kusuma Putri | Punya izin `approved` (bebas denda) dan izin `pending` dengan analisis sentimen AI |

---

## Ringkasan Data Dummy yang Dibuat

| Koleksi Firestore | Jumlah | Keterangan |
| :--- | :---: | :--- |
| `users` (+ Firebase Auth) | 7 | 1 Koordinator, 2 Asprak aktif, 1 Asprak *pending*, 3 Praktikan (NIM 14 digit) |
| `laboratories` | 3 | Lab A (RPL), Lab B (Jarkom), Lab C (Komputasi & AI) lengkap dengan `geotagId`, `geoPoint`, & `radiusMeters` |
| `classes` | 2 | `PPK Kelas A` (`PPK-A`) dan `Jarkom Kelas B` (`JARKOM-B`) |
| `memberships` | 5 | Keanggotaan praktikan aktif di kedua kelas |
| `sessions` | 5 | 1 sesi `open`, 2 sesi `not_open` (mendatang), 2 sesi `closed` (riwayat & denda) |
| `sessions/*/participations` | 5 | Presensi tepat waktu, presensi terlambat, izin `approved` (`excused_absence` + AI), izin `pending` (+ AI) |
| `fines` | 2 | 1 denda `unpaid` (`Rp10.000`) & 1 denda `paid` (`Rp15.000`) |
| `paymentTransactions` | 1 | 1 transaksi `success` (`SEED-ORD-JARKOM-01`) |

---

## Troubleshooting

- **`Missing credentials`**: Pastikan `GOOGLE_APPLICATION_CREDENTIALS` sudah diset di `.env.local` (untuk project asli), atau jalankan `npm run seed:emulator` untuk emulator lokal.
- **`fetch failed` saat mode emulator**: Pastikan Firebase Emulator sudah aktif di terminal lain (`npx firebase emulators:start --project demo-labcheckin-test --only auth,firestore`).
- **`HTTP 403` saat mode project asli**: Pastikan Service Account memiliki izin akses Firestore & Firebase Auth (mis. role *Firebase Admin SDK Administrator Service Agent* / *Editor*).
- **Ingin refresh tanggal sesi agar sesi `open` & `upcoming` selalu baru**: Cukup jalankan ulang `npm run seed` (atau `npm run seed:emulator`). Karena idempotent, dokumen lama akan diperbarui tanpa membuat duplikat.
