# Kontrak Akses Firestore (Sprint 2 – Sprint 4)

`firebase.json` menunjuk ke `firestore.rules` dan `firestore.indexes.json` dalam repositori. Akses klien dibatasi oleh UID, peran dari profil (`coordinator`, `assistant`, `student`), dan relasi kelas aktif. Profil dengan permintaan asisten yang belum disetujui (`role == 'student'` & `requestedRole == 'assistant'`) belum dapat mengakses koleksi domain sebagai praktikan atau asisten.

## Ringkasan Aturan Aktif (Sprint 4 — Sesuai `firestore.rules`)

| Koleksi | Praktikan (`student`) | Asprak (`assistant`) | Koordinator / Aslab (`coordinator`) | Penulis Tepercaya (Backend Admin SDK) |
| :--- | :--- | :--- | :--- | :--- |
| `users/{uid}` | Baca & buat profil awal milik sendiri | Baca profil milik sendiri (`allow list` ditutup) | Baca semua user & setujui/ubah peran (`student`/`assistant`) | Provisioning & verifikasi akun |
| `laboratories/{labId}` | Baca ruang lab aktif (untuk Peta & info ruang) | Baca ruang lab aktif | Baca semua ruang. Pembuatan, perubahan kode geotag dan status aktif, serta penghapusan melalui Express | Reservasi geotag aktif, validasi geofence dan penghapusan lab setelah memeriksa referensi |
| `classes/{classId}` | Baca kelas yang diikuti aktif (`isActiveMember`) | Baca kelas yang ditugaskan (`assistantId == uid`); **tidak bisa create/update** | Baca semua kelas. Pembuatan, perubahan kode, dan arsip melalui Express. Penugasan dan kebijakan tetap dapat dikelola Aslab | Reservasi kode kelas aktif dan validasi referensi, sesi, serta kebijakan denda |
| `memberships/{classId}_{uid}` | Baca keanggotaan milik sendiri | Baca roster kelas yang ditugaskan (`ownsMembershipClass`) | Create & update keanggotaan (bulk insert & perpindahan praktikan) | Verifikasi keanggotaan |
| `sessions/{sessionId}` | Baca sesi kelas aktif atau sesi yang memiliki partisipasinya | Baca dan tutup/arsip sesi pada kelas yang ditugaskan (`isAssignedAssistant`) | Baca seluruh sesi untuk Dashboard | Buat sesi, buka sesi, ubah jadwal, dan terbitkan QR |
| `sessions/*/participations/{uid}` | Baca partisipasi sendiri & buat pengajuan `leave` (`pending`) | Baca & list partisipasi pada kelas yang ditugaskan (`isAssignedAssistant`) | Baca & list seluruh partisipasi untuk Dashboard | Tulis `attendance`, keputusan `leave`, & hasil `ai` |
| `fines/{sessionId}_{uid}` | Baca tagihan milik sendiri (`read-only`) | Baca denda pada kelas yang ditugaskan (`read-only`) | Baca seluruh denda untuk Dashboard Keuangan (`read-only`) | Satu-satunya penulis (`allow write: if false`) |
| `paymentTransactions/{orderId}` | Riwayat dan status melalui API | Ditolak | Rekap melalui API | Baca/tulis dokumen privat. API hanya mengembalikan field laporan |
| `deviceTokens`, `deviceTokenLocks`, `notificationJobs` | Ditolak | Ditolak | Ditolak | Dikelola penuh oleh Express API & Push Worker |

---

## Catatan Baseline Query & Batas Metadata (Sejak Sprint 2)

| Pembacaan | Batas query |
|---|---|
| Kelas asisten | Filter `assistantId == uid`. Daftar aktif juga memfilter `isArchived == false`. |
| Kelas praktikan | Baca membership dengan `studentId == uid`. Baca dokumen kelas berdasarkan ID jika membership aktif. |
| Membership kelas bagi asisten | Filter `classId`. Rules memakai Asprak yang saat ini ditugaskan pada dokumen kelas. |
| Jadwal | Query per `classId` yang dapat diakses. Jadwal aktif memfilter `isArchived == false` dan mengurutkan `startsAt` naik. Setelah membership nonaktif, praktikan masih dapat membuka sesi yang memiliki record partisipasinya. |
| Rekap satu sesi | Query subkoleksi partisipasi sesi untuk asisten pemilik kelas. Praktikan membaca dokumen partisipasinya langsung dengan UID sebagai ID. |
| Riwayat praktikan | Query grup `participations` dengan `studentId == uid` dan `kind` sesuai layar, urut `createdAt` turun untuk menampilkan catatan terbaru. |
| Antrean izin asisten | Query grup `participations` per `classId` dengan `kind == 'leave'` dan `status == 'pending'`. |

Query grup mengandalkan `studentId`, `classId`, dan `kind` yang dikunci sejak dokumen dibuat. Simpan nama koleksi `participations` khusus untuk record sesi dengan kontrak tersebut.

Batas metadata sebelum disimpan adalah 200 karakter untuk nama kelas, mata praktikum, judul sesi, dan ruang, 64 karakter untuk kode kelas, serta 100 karakter untuk zona waktu. Nilai tersebut harus terisi setelah spasi tepi dipangkas.

## Batas backend

- Aslab menulis keanggotaan dari klien. Rules memvalidasi profil tujuan dan relasi kelas saat aktivasi. Pada pemindahan dengan asal yang dicatat, sumber harus dinonaktifkan dalam transaksi yang sama. Deaktivasi hanya mengubah status aktif dan timestamp.
- Hanya API Express yang membuat sesi. API memeriksa kelas, lab aktif, jadwal, dan reservasi ruang secara transaksional. Kelas yang diarsipkan tidak lagi menahan reservasi. Asprak yang masih ditugaskan dapat mengarsipkan sesi yang belum dibuka.
- Express menghapus lab yang tidak memiliki referensi. Dokumen transaksi pembayaran tetap privat. Endpoint riwayat, status, dan rekap menggunakan proyeksi field dan otorisasi pemilik atau Aslab.
- Praktikan yang telah dipindahkan bisa membaca label kelas, mata kuliah, dan kode melalui API bila memiliki record partisipasi pada sesi lama. Rules kelas tetap mensyaratkan keanggotaan aktif.
- Aplikasi, Rules, Express, dan Worker memperlakukan Asprak aktif sebagai profil dengan `role == 'assistant'` dan `requestedRole == 'assistant'`. Aslab boleh menyetujui atau menolak pendaftaran yang masih tertunda. Penugasan `aslabId` tidak membatasi hak Aslab institusi.
- Login tetap menggunakan email dan kata sandi Firebase. NIM adalah metadata profil. NIM yang cocok dengan beberapa akun ditolak sebagai referensi impor ambigu, dan Aslab dapat memilih UID yang tepat.
- Worker AI memakai OAuth service account dan memverifikasi status akun melalui Express. Worker memeriksa pemilik izin atau penugasan Asprak, lalu membatasi pembaruan ke `ai` dan `updatedAt`. Rules tetap menolak perubahan AI oleh klien.
