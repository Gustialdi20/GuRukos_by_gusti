# GuRu Kos (Gusti Rupiah Anak Kos)

**GuRu Kos** (by **Gusti Aldi Romadhoni**) adalah aplikasi web progresif (*PWA-ready*) untuk manajemen keuangan pribadi anak kost. Aplikasi ini membantu menghitung batas pengeluaran harian aman menuju tanggal kiriman, mengatur pos anggaran bulanan, mencatat tagihan rutin kost, menghitung patungan, serta mengekspor mutasi pengeluaran ke PDF.

## Fitur Utama

* **Autentikasi & Sinkronisasi Data:**
  * Pendaftaran akun baru dan masuk akun dengan enkripsi kata sandi SHA-256.
  * Mendukung sinkronisasi cloud (Firebase Auth & Firestore) serta cadangan otomatis ke `localStorage`, dilengkapi fitur ekspor/impor cadangan `.json` dan reset data.
* **Beranda & Jatah Harian Aman:**
  * Menampilkan sisa saldo aktif (dengan mode sembunyikan saldo) dan kalkulasi otomatis **Jatah Harian Aman** berdasarkan sisa hari (`H-`) menuju kiriman.
  * Pintasan **Catat Cepat 1-Tap** yang dapat ditambah, diubah, atau dihapus, serta riwayat transaksi dengan filter *Semua*, *Keluar*, dan *Masuk*.
* **Pos Kost (Anggaran & Target Hari):**
  * Pengaturan sisa hari menuju kiriman untuk menghitung ulang jatah harian secara dinamis.
  * Pengelolaan batas anggaran per pos (*Makan & Minum*, *Tagihan Kost & WiFi*, *Kebutuhan Harian & Laundry*, *Dana Darurat*, *Jajan & Hiburan*, dan *Lain-lain*).
* **Akun & Dompet:**
  * Pengelolaan profil penghuni kost (nama, kamar kost, kampus), pembagian saldo dompet/rekening/e-wallet, dan ubah kata sandi.
* **Tagihan & Kalkulator Patungan:**
  * Pengingat tagihan rutin kost (sewa kamar, WiFi, listrik, galon) yang otomatis tercatat sebagai pengeluaran saat ditandai lunas.
  * Kalkulator patungan dengan pembulatan kelipatan Rp 500 dan tombol salin format pesan WhatsApp.
* **Statistik, Mode Tanggal Tua & Mutasi PDF:**
  * **Mode Tanggal Tua** untuk mengunci 20% sisa saldo agar aman hingga akhir bulan.
  * Grafik proporsi pengeluaran per pos, filter mutasi pengeluaran, serta pratinjau dan unduh laporan PDF menggunakan `jsPDF` dan `jsPDF-AutoTable`.

## Struktur Repositori

```text
dashboard_full_GuRu_kos/
├── index.html      # Struktur antarmuka utama dan modal aplikasi
├── style.css       # Gaya visual kustom, animasi, dan aturan cetak PDF
├── app.js          # Logika aplikasi, state management, autentikasi, dan generator PDF
├── netlify.toml    # Konfigurasi deploy otomatis, redirect SPA, dan header keamanan Netlify
├── .gitignore      # Daftar file/folder yang diabaikan Git
└── README.md       # Dokumentasi proyek