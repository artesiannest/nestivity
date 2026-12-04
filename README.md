# Nestivity | GitHub Pages + Supabase + Clarra

Dashboard, timer kerja, Kanban, tugas, kalender, laporan, serta Sticky Notes khusus catatan penting. Menu **Keuangan** mencatat pemasukan, pengeluaran dan transfer antar-rekening.

## 1. Supabase dan akun

1. Buat proyek Supabase dan jalankan isi `supabase/migrations/20261204000100_nestivity.sql` di SQL Editor satu kali, lalu jalankan `supabase/migrations/20261204000200_preserve_finance.sql` dan `20261204000300_preserve_businesses.sql`. Jika memakai CLI, gunakan `supabase login`, `supabase link --project-ref PROJECT_REF`, lalu `supabase db push` sebagai pengganti SQL Editor.
2. Buka **Authentication → Users → Add user** untuk membuat akun email dan kata sandi. Konfirmasi akun saat membuatnya. Untuk penggunaan pribadi, nonaktifkan pendaftaran publik di pengaturan Authentication.
3. Isi `supabaseUrl` dan `supabasePublishableKey` di `config.js` dengan Project URL dan publishable key (atau anon key lama). Kolom kosong menjalankan mode lokal.

RLS memisahkan data per akun. Simpan service role key, kunci Groq, VAPID private key, dan Cron secret di sisi server. Jangan commit nilainya.

## 2. Chat Clarra

1. Buat kunci di [Groq Console](https://console.groq.com/keys), lalu simpan sebagai `GROQ_API_KEY` di **Edge Functions → Secrets**. Opsional `GROQ_MODEL`, dengan nilai bawaan `openai/gpt-oss-20b`.
2. Dari root paket, setelah menghubungkan CLI dengan proyek yang sama, jalankan `supabase functions deploy clarra-chat`.
3. Setelah situs diunggah, login dan buka **Clarra**. Coba tanya *Apa tugas saya besok?*

Groq menerima pertanyaan, beberapa pesan chat terakhir, dan ringkasan judul proyek serta tugas terbuka akun aktif. Isi Sticky Notes dan catatan panjang tidak dikirim. Chat disimpan dalam memori halaman. Clarra bisa menjawab pertanyaan lewat chat. Dari panel Breakdown Proyek, Clarra menyusun saran dan kamu memilih tugas yang akan disimpan.

### Breakdown proyek dengan Clarra

Di kotak chat, ketik **Buatkan breakdown tugas untuk proyek [nama proyek]**. Clarra langsung menyusun rancangan jika nama proyek cocok dengan satu proyek aktif. Jika namanya belum jelas, pilih proyek dari pilihan yang muncul di chat. Klik **Lihat Rancangan Tugas**, centang yang ingin disimpan, lalu klik **Tambahkan Tugas Terpilih**.

Jika Edge Function sudah di-deploy dari paket Breakdown Proyek sebelumnya, pembaruan ini cukup dipasang di GitHub Pages. Pertahankan `config.js` yang sudah terisi.

Buka proyek aktif, lalu pilih **Breakdown dengan Clarra**. Beri fokus tambahan bila perlu dan klik **Buat Breakdown**. Centang saran yang kamu inginkan, klik **Tambahkan Tugas Terpilih**, lalu buka Board Proyek. Tugas baru masuk ke **Akan Dikerjakan**. Clarra menggunakan nama, deskripsi, milestone, tenggat dan daftar tugas proyek yang dipilih. Tanggal disarankan bila proyek mempunyai tenggat yang masih berlaku.

Untuk pembaruan dari versi sebelumnya, unggah frontend dan pertahankan `config.js`. Deploy ulang `clarra-chat` dari folder hasil ekstrak. Contoh untuk CLI Supabase dengan opsi `--remote`:

```bat
npx supabase functions deploy clarra-chat --remote=PROJECT_REF --use-api
```

Pembaruan breakdown memakai data proyek dan tugas yang sudah tersedia di Supabase. Skema database yang sudah terpasang tidak membutuhkan migrasi tambahan.

## 3. Notifikasi Web Push

Jalankan `node setup/generate-keys.cjs` dari root paket untuk membuat kunci.

| Nilai | Isi di |
| --- | --- |
| `VAPID_PUBLIC_KEY` | Edge Functions Secrets dan `vapidPublicKey` di `config.js` |
| `VAPID_PRIVATE_KEY` | Edge Functions Secrets |
| `VAPID_SUBJECT` | Edge Functions Secrets, misalnya `mailto:email-anda@example.com` |
| `CRON_SECRET` | Edge Functions Secrets dan Supabase Vault dengan nama `nestivity_cron_secret` |
| Project URL | Supabase Vault dengan nama `nestivity_project_url`, tanpa slash di akhir |

1. Deploy dengan `supabase functions deploy clarra-reminders --no-verify-jwt`. Fungsi ini memeriksa `CRON_SECRET`.
2. Aktifkan **pg_cron** dan **pg_net**. Jalankan `setup/cron.sql` dari SQL Editor setelah kedua entri Vault tersedia.
3. Di situs GitHub Pages yang memakai HTTPS, login buka **Clarra → Pengingat Clarra**. Pilih rentang dan zona, klik **Aktifkan di perangkat ini**, lalu izinkan notifikasi browser. Ulangi di setiap perangkat. Di iPhone/iPad yang mendukung Web Push, tambahkan Nestivity ke layar utama dan aktifkan dari sana.
4. Untuk verifikasi, buat tugas terbuka dengan tanggal pengerjaan atau tenggat besok. Setelah pukul 08.00 di zona pilihan, tunggu satu siklus Cron (lima menit). Cek logs **clarra-reminders** dan riwayat Cron bila diperlukan. Respons terbaru pg_net dapat diperiksa dengan `select id, status_code, content from net._http_response order by id desc limit 10;`.

Ringkasan dikirim sekali sehari per perangkat, mulai pukul 08.00 hingga sebelum 22.00 jika ada tugas terbuka dalam rentang. Notifikasi hanya memuat jumlah tugas. Ketuk untuk melihat rincian. Jika perangkat dipakai bersama, pilih **Nonaktifkan di perangkat ini**.

## 4. GitHub Pages

Unggah `index.html`, `app.js`, `cloud.js`, `clarra-format.js`, `finance.js`, `business.js`, `pwa.js`, `styles.css`, `cloud.css`, `config.js`, `sw.js`, `manifest.webmanifest`, `.nojekyll`, dan folder `assets/` ke root repository. Folder `supabase/` dan `setup/` digunakan saat menyiapkan backend.

Di **Settings → Pages → Deploy from a branch**, pilih `main` dan `/(root)`. Frontend berjalan tanpa proses build dengan jalur aset relatif.

## Pasang di HP dan gunakan offline
Nestivity memakai animasi treadmill Nestiara saat memeriksa sesi dan membuka ruang kerja. Animasi berhenti saat aplikasi siap, serta tampil sebagai gambar diam jika pengurangan gerakan diaktifkan.

- Buka situs GitHub Pages melalui HTTPS. Di **Pengaturan → Pasang Aplikasi**, gunakan tombol **Pasang Nestivity** bila tersedia. Di Chrome/Edge Android, pilihan pemasangan juga tersedia pada menu browser. Di Safari iPhone, buka **Bagikan → Tambahkan ke Layar Utama**.
- Setelah kunjungan online pertama selesai, PWA menyimpan tampilan dan aset agar bisa dibuka kembali saat offline. Dalam mode Supabase, login dan buka workspace secara online terlebih dahulu. Saat koneksi terputus, sesi yang masih berlaku dapat membuka salinan lokal workspace. Perubahan dikirim ke Supabase saat koneksi kembali. Login baru dan chat Clarra memerlukan internet.
- Di HP, buka navigasi dari ikon menu atau **Lainnya**, lalu tutup dengan **×** di kanan atas sidebar, dengan mengetuk area gelap di luar sidebar, atau dengan memilih halaman.

## Lini Bisnis

Buka **Lini Bisnis → Tambah Lini Bisnis**. Isi nama, bidang, informasi, dan tautan utama. Dari kartu, pilih **Buka Lini Bisnis** untuk menuju laman bisnis, **Proyek Baru** untuk langsung memilih area bisnis tersebut, atau **Lihat Proyek** untuk memfilter proyek aktif. Untuk menghubungkan proyek lama, buka **Edit Proyek → Area kerja** dan pilih nama lini bisnis. Area bisnis mengikuti nama profil ketika profil diubah. Mengarsipkan bisnis menyembunyikannya dari pilihan proyek baru sementara proyek yang sudah terhubung tetap tersedia.

Di chat Clarra, bubble kamu berlabel **Nestiara**. Tekan **Enter** untuk mengirim atau **Shift + Enter** untuk membuat baris baru.

Untuk memperbarui instalasi dari versi Keuangan, pertahankan konfigurasi lama, jalankan migrasi `20261204000300_preserve_businesses.sql`, lalu unggah frontend.

## Keuangan

Buka **Keuangan** di sidebar. Di HP, buka sidebar melalui **Lainnya**. Rekening yang tersedia adalah **BCA**, **Blu by BCA**, **Mandiri**, dan **BNI**. Isi saldo sebelum transaksi pertama melalui **Atur Saldo Awal**. Catat transaksi berdasarkan tanggal, rekening, kategori, dan nominal Rupiah. Gunakan **Transfer** untuk perpindahan uang sendiri; nominalnya mengurangi saldo asal dan menambah saldo tujuan. Catat biaya transfer sebagai pengeluaran tersendiri bila ada.

Saldo rekening dihitung dari seluruh catatan. Ringkasan pemasukan dan pengeluaran mengikuti filter bulan, rekening, dan jenis. Saldo ini berasal dari pencatatanmu sendiri. Data keuangan ikut tersinkron melalui akun Supabase dan tidak termasuk konteks yang dikirim ke Groq.

Jika memperbarui instalasi yang sudah terhubung ke Supabase, jalankan migrasi `20261204000200_preserve_finance.sql` saja bila migrasi awal sudah terpasang. Pertahankan `config.js` lama ketika mengunggah frontend.

## Migrasi data

Pada URL situs yang sama, setelah login buka **Pengaturan → Akun & Sinkronisasi → Impor data dari versi lokal**. Bila berpindah URL, unduh cadangan JSON dari versi lama dan pulihkan ke akun baru. Kedua tindakan menggantikan data aktif. Jika dua perangkat bertabrakan saat menyimpan, Nestivity menahan perubahan dan meminta pilihan versi di Pengaturan. Bila memilih versi Supabase, aplikasi mencoba mengunduh cadangan versi perangkat.

## Referensi

- [Publikasi GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- [Penjadwalan Edge Functions](https://supabase.com/docs/guides/functions/schedule-functions)
- [Otorisasi Edge Functions](https://supabase.com/docs/guides/functions/auth-headers)
- [Model bawaan Groq](https://console.groq.com/docs/model/openai/gpt-oss-20b)
