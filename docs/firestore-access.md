# Kontrak Akses Firestore (Sprint 2 – Sprint 4)

`firebase.json` menunjuk ke `firestore.rules` dan `firestore.indexes.json` dalam repositori. Akses klien dibatasi oleh UID, peran dari profil (`coordinator`, `assistant`, `student`), dan relasi kelas aktif. Profil dengan permintaan asisten yang belum disetujui (`role == 'student'` & `requestedRole == 'assistant'`) belum dapat mengakses koleksi domain sebagai praktikan atau asisten.

## Ringkasan Aturan Aktif (Sprint 4 — Sesuai `firestore.rules`)

| Koleksi | Praktikan (`student`) | Asprak (`assistant`) | Koordinator / Aslab (`coordinator`) | Penulis Tepercaya (Backend Admin SDK) |
| :--- | :--- | :--- | :--- | :--- |
| `users/{uid}` | Baca & buat profil awal milik sendiri | Baca profil milik sendiri (`allow list` ditutup) | Baca semua user & setujui/ubah peran (`student`/`assistant`) | Provisioning & verifikasi akun |
| `laboratories/{labId}` | Baca ruang lab aktif (untuk Peta & info ruang) | Baca ruang lab aktif | CRUD penuh ruang lab, `geotagId`, `geoPoint`, & `radiusMeters` | Validasi geofence saat check-in |
| `classes/{classId}` | Baca kelas yang diikuti aktif (`isActiveMember`) | Baca kelas yang ditugaskan (`assistantId == uid`); **tidak bisa create/update** | CRUD kelas, kebijakan `gracePeriodMinutes`, `fineAmount`, `labId`, & `aslabId` | Validasi sesi & kebijakan denda |
| `memberships/{classId}_{uid}` | Baca keanggotaan milik sendiri | Baca roster kelas yang ditugaskan (`ownsMembershipClass`) | Create & update keanggotaan (bulk insert & perpindahan praktikan) | Verifikasi keanggotaan |
| `sessions/{sessionId}` | Baca sesi kelas aktif atau sesi yang memiliki partisipasinya | Baca, buat (`not_open`), & tutup/arsip sesi pada kelas yang ditugaskan (`isAssignedAssistant`) | Baca seluruh sesi untuk Dashboard | Buka sesi, ubah jadwal, & terbitkan QR |
| `sessions/*/participations/{uid}` | Baca partisipasi sendiri & buat pengajuan `leave` (`pending`) | Baca & list partisipasi pada kelas yang ditugaskan (`isAssignedAssistant`) | Baca & list seluruh partisipasi untuk Dashboard | Tulis `attendance`, keputusan `leave`, & hasil `ai` |
| `fines/{sessionId}_{uid}` | Baca tagihan milik sendiri (`read-only`) | Baca denda pada kelas yang ditugaskan (`read-only`) | Baca seluruh denda untuk Dashboard Keuangan (`read-only`) | Satu-satunya penulis (`allow write: if false`) |
| `paymentTransactions/{orderId}` | Baca riwayat transaksi milik sendiri (`read-only`) | Ditolak | Baca seluruh transaksi untuk Dashboard Keuangan (`read-only`) | Satu-satunya penulis (`allow write: if false`) |
| `deviceTokens`, `deviceTokenLocks`, `notificationJobs` | Ditolak | Ditolak | Ditolak | Dikelola penuh oleh Express API & Push Worker |

---

## Catatan Baseline Query & Batas Metadata (Sejak Sprint 2)

| Pembacaan | Batas query |
|---|---|
| Kelas asisten | Filter `assistantId == uid`. Daftar aktif juga memfilter `isArchived == false`. |
| Kelas praktikan | Baca membership dengan `studentId == uid`. Baca dokumen kelas berdasarkan ID jika membership aktif. |
| Membership kelas bagi asisten | Filter `classId` dan `assistantId == uid` pada kelas miliknya. |
| Jadwal | Query per `classId` yang dapat diakses. Jadwal aktif memfilter `isArchived == false` dan mengurutkan `startsAt` naik. Setelah membership nonaktif, praktikan masih dapat membuka sesi yang memiliki record partisipasinya. |
| Rekap satu sesi | Query subkoleksi partisipasi sesi untuk asisten pemilik kelas. Praktikan membaca dokumen partisipasinya langsung dengan UID sebagai ID. |
| Riwayat praktikan | Query grup `participations` dengan `studentId == uid` dan `kind` sesuai layar, urut `createdAt` turun untuk menampilkan catatan terbaru. |
| Antrean izin asisten | Query grup `participations` dengan `assistantId == uid` dan `kind == 'leave' serta filter `status` jika diperlukan. |

Query grup mengandalkan `studentId`, `assistantId`, dan `kind` yang dikunci sejak dokumen dibuat. Simpan nama koleksi `participations` khusus untuk record sesi dengan kontrak tersebut.

Batas metadata sebelum disimpan adalah 200 karakter untuk nama kelas, mata praktikum, judul sesi, dan ruang, 64 karakter untuk kode kelas, serta 100 karakter untuk zona waktu. Nilai tersebut harus terisi setelah spasi tepi dipangkas.

## Batas backend

- Enrolment memakai Admin SDK dan transaksi yang memeriksa token pemanggil, peran asisten, kepemilikan kelas aktif, dan profil praktikan yang dituju. Backend mengambil nama dan NIM dari profil serta menetapkan ID dan pemilik membership dari kelas. Profil dengan permintaan asisten yang tertunda tidak memenuhi syarat sebagai praktikan.
- Klasifikasi AI memakai Admin SDK dan memeriksa token, identitas pemilik permintaan atau asisten pemilik kelas, jenis record izin, serta status proses. Hasil hanya boleh ditulis untuk `requestId` yang masih aktif. Batasi penulisan ke field `ai` dan `updatedAt`.
- Rules menolak mutasi membership oleh klien dan perubahan field AI setelah izin dibuat. Endpoint enrolment dan klasifikasi perlu menegakkan pemeriksaan di atas pada saat diintegrasikan.
