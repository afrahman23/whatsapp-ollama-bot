---
title: Panduan Instalasi & Konfigurasi macOS
description: Panduan langkah demi langkah bagi pengguna Mac untuk menjalankan WhatsApp Ollama Bot menggunakan Baileys WebSocket, Ollama lokal (qwen3:8b), dan OrbStack.
order: 1
---

# Panduan Instalasi & Konfigurasi — macOS (End User)

Aplikasi ini menghubungkan **WhatsApp** ke **server Ollama lokal** di Mac menggunakan **Baileys WebSocket** (tanpa Chrome/Chromium/Puppeteer), dilengkapi **Web Dashboard** untuk konfigurasi, manajemen grup, file event CSV, dan verifikasi pembayaran.

```mermaid
flowchart LR
    U["End User / Admin (Browser)"] -->|"http://localhost:3000"| C["Container: wa-group-bot\n(OrbStack / Docker Compose)"]
    WA["WhatsApp & Grup WA"] <-->|"Baileys WebSocket"| C
    C -->|"http://host.docker.internal:11434"| O["Ollama Lokal di Mac\n(qwen3:8b)"]
```

> [!NOTE]
> Dokumentasi ini dirancang rapi dalam format Markdown ber-*frontmatter* agar siap dibaca di GitHub maupun dimasukkan langsung ke folder `content/` pada situs dokumentasi [CelestialDocs](https://celestialdocs.hyperoot.dev/) ([GitHub](https://github.com/HYP3R00T/CelestialDocs)).

---

## Ringkasan Prasyarat (To-Do Cepat)

- [ ] **Git** terinstal (melalui Homebrew)
- [ ] **Ollama** aktif di lokal dengan model **`qwen3:8b`** (atau sesuai spesifikasi Mac)
- [ ] **OrbStack** terinstal sebagai Docker engine di Mac
- [ ] Repo di-clone, salin `.env.sample` → `.env`, & jalankan `docker compose up -d --build`
- [ ] Web Dashboard dibuka di `http://localhost:3000/`

---

## Tahap 1 — Persiapan (Prasyarat di MacBook)

### 1. Instal Git melalui Homebrew

Buka **Terminal**, lalu pasang Homebrew (lewati jika sudah terinstal):

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

Pasang dan verifikasi Git:

```bash
brew install git
git --version
```

### 2. Instal Ollama & Unduh Model Lokal (`qwen3:8b`)

Unduh Ollama untuk macOS dari [ollama.com/download/mac](https://ollama.com/download/mac) **atau** jalankan melalui Terminal:

```bash
curl -fsSL https://ollama.com/install.sh | sh
ollama --version
```

> [!TIP]
> Pemilihan model LLM lokal bebas disesuaikan dengan spesifikasi Mac Anda.
> Contoh pada panduan ini menggunakan **`qwen3:8b`** di **MacBook Air M4 (16 GB RAM)**.
> Referensi ukuran & performa model:
> - [Run Local AI on Mac — Refurb.me](https://www.refurb.me/blog/run-local-ai-on-mac)
> - [Apple M4 16GB LLM Benchmark — LlamaPerf](https://llamaperf.com/gpu/m4-16gb)
> - [Daftar Model — Ollama Library](https://ollama.com/library)

Unduh dan jalankan model `qwen3:8b` (tunggu hingga selesai mengunduh ±5,2 GB):

```bash
ollama run qwen3:8b
```

*(Tekan `Ctrl + D` atau ketik `/bye` untuk keluar dari sesi prompt interaktif.)*

#### Verifikasi Model Tersedia

```bash
ollama list
```

Contoh output:

```text
NAME        ID              SIZE      MODIFIED
qwen3:8b    500a1f067a9f    5.2 GB    5 days ago
```

#### Testing Generate Text (API Lokal Ollama)

```bash
curl http://localhost:11434/api/generate -d '{
  "model": "qwen3:8b",
  "prompt": "Jelaskan cara kerja Ollama secara singkat",
  "stream": false
}'
```

#### Cek Status GPU/RAM Model Berjalan

```bash
ollama ps
```

Contoh output:

```text
NAME        ID              SIZE      PROCESSOR    CONTEXT    RUNNER      UNTIL
qwen3:8b    500a1f067a9f    5.6 GB    100% GPU     4096       llamacpp    4 minutes from now
```

### 3. Instal OrbStack (Docker Engine untuk macOS)

OrbStack digunakan untuk menjalankan aplikasi Node.js WhatsApp Bot dalam satu container ringan:

```bash
brew install orbstack
```

Buka aplikasi **OrbStack** sekali dari *Applications* / *Spotlight* hingga engine berstatus aktif.

---

## Tahap 2 — Instalasi Aplikasi

Ollama di Tahap 1 kini berperan sebagai backend inferensi lokal bagi aplikasi chatbot WhatsApp ini.

1. **Clone repo, salin `.env`, & jalankan container**:

   ```bash
   cd ~
   git clone https://github.com/afrahman23/whatsapp-ollama-bot
   cd whatsapp-ollama-bot
   cp .env.sample .env
   docker compose up -d --build
   ```

2. **Pastikan container berjalan** dengan `docker ps`:

   ```text
   CONTAINER ID   IMAGE                             COMMAND                  CREATED         STATUS         PORTS                      NAMES
   e3c7e074753f   whatsapp-ollama-group-bot:local   "docker-entrypoint.s…"   9 seconds ago   Up 9 seconds   127.0.0.1:3000->3000/tcp   wa-group-bot
   ```

3. **Buka `http://localhost:3000/`** → langsung ke **Panel 2** dan scan **QR code** dari HP yang dikhususkan untuk WA bot. *(Opsional cek log: `docker compose logs -f`.)*

---

## Tahap 3 — Konfigurasi Awal Lewat Web Dashboard

Gunakan dashboard `http://localhost:3000/` dari atas ke bawah:

| Bagian Dashboard | Langkah yang Dilakukan |
| :--- | :--- |
| **Header Kanan Atas (`⚙️`)** | Klik ikon **⚙️** untuk membuka pop-up **Konfigurasi Tunggal (.env)** → sesuaikan `AUTHORIZED_ADMINS`, `DASHBOARD_PASSWORD`, `OPERATOR_WA`, nominal iuran, dll. → klik **💾 Simpan .env**. |
| **1. Auto-Deteksi Ollama & Model** | Klik **🔍 Deteksi Ollama** → pilih model `qwen3:8b` (terhubung ke `host.docker.internal:11434`) → klik **Simpan ke .env**. |
| **2. Koneksi WA & Scan QR** | Klik **🔄 Refresh** → scan QR code melalui WhatsApp di ponsel (**Settings → Linked Devices → Link a Device**). |
| **3. Auto-Deteksi Grup WA Bot** | Klik **🔍 Deteksi Grup ID** → pastikan bot berstatus **Admin ✅** pada grup target → klik **Pilih**. |
| **Header Kanan Atas (`🔄 Restart Bot WA`)** | Klik **🔄 Restart Bot WA** agar semua perubahan `.env` langsung aktif. |

### Referensi Variabel `.env` Utama

| Variabel | Contoh Nilai | Keterangan |
| :--- | :--- | :--- |
| `OLLAMA_HOST` | `localhost` *(otomatis `host.docker.internal` di Docker)* | Host server Ollama lokal |
| `OLLAMA_PORT` | `11434` | Port API Ollama lokal |
| `OLLAMA_MODEL` | `qwen3:8b` | Nama model LLM aktif |
| `TARGET_GROUP_ID` | `120363432531973140@g.us` | ID grup WA yang dipantau bot |
| `ACTIVE_EVENT` | `20261227_futsal#1` | Kode event aktif (`YYYYMMDD_event#ke`) |
| `CSV_FILE` | `./data_pembayaran/pembayaran_20261227_futsal#1.csv` | Lokasi file CSV pembayaran aktif |
| `AUTHORIZED_ADMINS` | `08119988105` | Nomor WA admin yang boleh memakai `/lunas` |
| `OPERATOR_WA` | `08119988105` | Nomor tujuan testing kirim list kosong |
| `REFUND_DEADLINE_HOURS` | `72` | Batas waktu refund (3×24 jam) |
| `DASHBOARD_PASSWORD` | `ganti-password-anda` | Password konfirmasi untuk `/lunas`, `/hapus`, `/refund`, & reset event |

> [!WARNING]
> Jangan meng-commit folder `auth_info/` maupun file `.env` ke GitHub publik karena menyimpan sesi WhatsApp dan kredensial admin.

---

## Tahap 4 — Penggunaan Harian (Panel 4–7)

### Panel 4 — File Event & Tag Grup Otomatis (`YYYYMMDD_event#ke`)

1. **Penamaan file CSV**: gunakan format `pembayaran_YYYYMMDD_event#ke.csv` atau `YYYYMMDD_event#ke.csv`.
   - `pembayaran_20261227_futsal#1.csv` → **`Event '#futsal 1, tanggal 27 Desember 2026'`**
   - `pembayaran_20270103_futsal#2.csv` → **`Event '#futsal 2, tanggal 3 Januari 2027'`**
2. **Upload atau Pilih File**: unggah CSV baru lewat **⬆ Upload & Aktifkan** (tersimpan di `./data_pembayaran/`) atau pilih dari dropdown lalu klik **✔ Aktifkan**.
3. **Preview**: buka lipatan **👀 Lihat preview teks list pendaftaran kosong** untuk memeriksa format:
   ```text
   Event '#futsal 1, tanggal 27 Desember 2026'
   1. 
   2. 
   3. 
   4. 
   ```
4. **Testing ke Nomor Operator WA**: masukkan nomor operator (mis. `08119988105`) lalu klik **🧪 Test ke Operator WA** untuk memeriksa tampilan pesan di WhatsApp pribadi.
5. **Kirim ke Grup WA (Approved)**: centang **Kirim list pendaftaran kosong ke grup WA otomatis setelah checklist dan klik tombol approved**, lalu klik **✅ Approved & Kirim ke Grup** dan konfirmasi dialog.

### Panel 5 — Kontrol Anggota

- **`/lunas`**: menandai anggota lunas, membuat nomor invoice, mengirim kwitansi, dan memasukkan nama ke daftar resmi event aktif.
- **`/hapus`**: menandai status `BATAL_PENDING_REFUND`, menghapus nama dari list aktif, dan mengirim list terbaru ke grup.
- **`/refund`**: memproses refund (dibatasi `REFUND_DEADLINE_HOURS`, default 72 jam).

### Panel 6 — State List Aktif (`state_daftar_grup.json`)

- Memantau daftar peserta & *timestamp* WhatsApp per event.
- Untuk event mingguan/bulanan baru, pilih tag/event pada dropdown lalu klik **🗑️ Reset Event** (memerlukan password admin).

### Panel 7 — Status Log & Token AI

- Memantau status koneksi WA, sinkronisasi grup, perintah dashboard, dan penggunaan token Ollama (`Model`, `Token In`, `Token Out`).

---

## Fitur Penjaga Grup (Timestamp, Typo & Validasi Data)

Bot menjaga daftar hadir di grup target berdasarkan data resmi CSV dan *timestamp* WhatsApp. Status pembayaran & penolakan dikirim **japri** (tidak di-broadcast ke grup agar privasi anggota terjaga):

| Skenario Input di Grup | Tindakan di Grup (Bersih) | Notifikasi Japri |
| :--- | :--- | :--- |
| **Typo huruf / nama pendek unik** (`6. Jong` → `Jong un`, `LUNAS`) | Dinormalisasi ke `6. Jong un` (tanpa duplikat) | *Tidak ada teguran belum bayar* |
| **Nama terlewat saat copas** (`Prabowo` hilang) | Dikembalikan otomatis ke `6. Prabowo` sesuai *timestamp* | *Tidak ada* |
| **Salah urutan & huruf kecil** (`3. prabowo`) | Dikembalikan ke urutan asli `6. Prabowo` + kapitalisasi rapi | *Tidak ada* |
| **Status bukan `LUNAS`** (`mahatir` / `Netanyahu` / `Prabowo` refunded) | Dihapus dari list grup (tanpa menyebut alasan di grup) | Pesan tegas sesuai status: `BATAL_PENDING_REFUND`, `BELUM`, atau `REFUNDED` |
| **Ambigu (≥2 cocok) / tidak ada di CSV** | Tidak dimasukkan ke list resmi | Diminta tulis nama lengkap sesuai data resmi |

### Contoh Hasil Uji Nyata (`30/12/2026`)

```text
# Input menyelip + typo huruf kecil (10.08.58)
1. Trump
2. Xi Jinping
3. prabowo
4. Macron
5. Pedro Sanchez
6. Jong un

# Balasan otomatis bot (10.09.23) — urutan & kapitalisasi terkoreksi
Event '#futsal 1, tanggal 27 Desember 2026'
1. Trump
2. Xi Jinping
3. Macron
4. Pedro Sanchez
5. Jong un
6. Prabowo
```

Pesan japri (tegas sesuai status CSV):

```text
Halo, pendaftaran Mahatir pada Event '#futsal 1, tanggal 27 Desember 2026' belum dapat diproses karena status pembayaran saat ini: BATAL_PENDING_REFUND.

Halo, pendaftaran Netanyahu pada Event '#futsal 1, tanggal 27 Desember 2026' belum dapat diproses karena status pembayaran saat ini: BELUM.

Halo, pendaftaran Prabowo pada Event '#futsal 1, tanggal 27 Desember 2026' belum dapat diproses karena status pembayaran saat ini: REFUNDED.
```

Contoh invoice japri otomatis saat status diubah ke **`/lunas`**:

````text
*SISTEM LAPORAN KEUANGAN*
```INFORMASI PEMBAYARAN```
==========================

Terima kasih, transaksi pembayaran anda telah kami terima, dengan rincian sebagai berikut:

*Anngota:*
No      : A6
Nama  : Pedro Sanchez
Kelas   : Kluster 2

*Transaksi:*
Nomor  Inv. : ```XX112```
Tanggal : ```29-12-2026```
Metode : ```TRANSFER```
Operator : ```Administrator```

*Rincian Pembayaran:*
• IURAN 2026/2027(DESEMBER) Rp150.000
----------------------------------
*Total Pembayaran: Rp150.000*

*Informasi Hubungi:*
☎️ Admin 1: ```08xxx1xx```
☎️ Admin 2: ```08xxx2xx```

Hormat kami,
```Pengurus```
````

> Aturan pencocokan bersifat ketat: nama pendek minimal 3 karakter hanya dicocokkan otomatis jika unik (1 orang di CSV). Peserta non-`LUNAS` otomatis dibersihkan dari `state_daftar_grup.json`.

---

## Checklist Screenshot Dashboard (`images/`)

Simpan tangkapan layar Mac (`Cmd + Shift + 4`) di folder `images/` dengan nama berikut agar dokumentasi visual lengkap:

- [ ] `images/dashboard-overview.png` — tampilan utama Panel 1–3 & header (`⚙️` + `🔄 Restart Bot WA`)
- [ ] `images/dashboard-env-modal.png` — pop-up **Konfigurasi Tunggal (.env)** setelah klik ikon `⚙️`
- [ ] `images/dashboard-event.png` — Panel 4 (**File Event, Test Operator & Approved Grup**)
- [ ] `images/dashboard-members-state.png` — Panel 5–7 (**Kontrol Anggota, State Reset & Log Token AI**)

Setelah file gambar disimpan, tambahkan ke bagian terkait dengan sintaks:

```markdown
![Tampilan Utama Web Dashboard](images/dashboard-overview.png)
![Pop-up Konfigurasi .env](images/dashboard-env-modal.png)
![Panel Event, Testing & Approved](images/dashboard-event.png)
![Kontrol Anggota, State & Log AI](images/dashboard-members-state.png)
```

---

## Menghentikan & Merawat Layanan

```bash
# Lihat status container
docker compose ps

# Hentikan bot WhatsApp & dashboard
docker compose down

# Hentikan model Ollama untuk melepas RAM/GPU
ollama stop qwen3:8b
```

### Ganti Model Ollama (mis. `qwen3:8b` → `deepseek-r1:7b`)

`OLLAMA_MODEL` hanya dibaca saat startup. Setelah mengubah `.env` (atau memilih model di Panel 1), restart container dan hentikan model lama:

```bash
# 1. Restart bot agar membaca OLLAMA_MODEL terbaru dari .env, lalu lepas model lama
docker restart wa-group-bot && ollama stop qwen3:8b

# 2. Pastikan container berjalan
docker ps

# 3. Kirim 1 pesan list tes di grup, lalu cek model aktif di GPU
ollama ps
```

Contoh output setelah ada pesan list masuk *(kosong sebelum inferensi pertama adalah normal)*:

```text
NAME              ID              SIZE      PROCESSOR    CONTEXT    RUNNER      UNTIL
deepseek-r1:7b    755ced02ce7b    4.3 GB    100% GPU     4096       llamacpp    4 minutes from now
```

## Opsi Publikasi ke CelestialDocs

Untuk menampilkan panduan ini dengan antarmuka dokumentasi bergaya modern seperti [CelestialDocs](https://celestialdocs.hyperoot.dev/):

1. Clone template [HYP3R00T/CelestialDocs](https://github.com/HYP3R00T/CelestialDocs).
2. Salin `INSTALL_MAC.md` ke folder `content/` dan folder `images/` ke lokasi aset statis CelestialDocs.
3. Sesuaikan `frontmatter` (`title`, `description`, `order`) sesuai struktur koleksi/tab yang diinginkan.
