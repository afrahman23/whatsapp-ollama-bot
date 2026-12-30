---
title: "Panduan Instalasi & Konfigurasi macOS"
description: "Panduan langkah demi langkah bagi pengguna Mac untuk menjalankan WhatsApp Ollama Bot menggunakan Baileys WebSocket, Ollama lokal (qwen3:8b), dan OrbStack."
navLabel: "Instalasi macOS"
navIcon: "🍎"
draft: false
---

# Panduan Instalasi & Konfigurasi — macOS (End User)

Aplikasi ini menghubungkan **WhatsApp** ke **server Ollama lokal** di Mac menggunakan **Baileys WebSocket** (tanpa Chrome/Chromium/Puppeteer), dilengkapi **Web Dashboard** untuk konfigurasi, manajemen grup, file event CSV, dan verifikasi pembayaran.

```text
[Browser / Admin] --http://localhost:3000--> [Container: wa-group-bot (OrbStack)]
                                                   |                  ^
                             Baileys WebSocket     |                  | http://host.docker.internal:11434
                                                   v                  v
                                            [WhatsApp Group]   [Ollama Lokal di Mac (qwen3:8b)]
```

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

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
brew install git
git --version
```

### 2. Instal Ollama & Unduh Model Lokal (`qwen3:8b`)

Unduh Ollama untuk macOS dari [ollama.com/download/mac](https://ollama.com/download/mac) **atau** jalankan melalui Terminal:

```bash
curl -fsSL https://ollama.com/install.sh | sh
ollama --version
```

> **Tip:** Contoh ini menggunakan **`qwen3:8b`** pada **MacBook Air M4 (16 GB RAM)**. Referensi:
> - [Run Local AI on Mac — Refurb.me](https://www.refurb.me/blog/run-local-ai-on-mac)
> - [Apple M4 16GB LLM Benchmark — LlamaPerf](https://llamaperf.com/gpu/m4-16gb)
> - [Daftar Model — Ollama Library](https://ollama.com/library)

```bash
ollama run qwen3:8b
```

Verifikasi model tersedia:

```bash
ollama list
```

```text
NAME        ID              SIZE      MODIFIED
qwen3:8b    500a1f067a9f    5.2 GB    5 days ago
```

Testing generate text melalui API lokal Ollama:

```bash
curl http://localhost:11434/api/generate -d '{
  "model": "qwen3:8b",
  "prompt": "Jelaskan cara kerja Ollama secara singkat",
  "stream": false
}'
```

Cek status GPU/RAM:

```bash
ollama ps
```

```text
NAME        ID              SIZE      PROCESSOR    CONTEXT    RUNNER      UNTIL
qwen3:8b    500a1f067a9f    5.6 GB    100% GPU     4096       llamacpp    4 minutes from now
```

### 3. Instal OrbStack (Docker Engine untuk macOS)

```bash
brew install orbstack
```

Buka aplikasi **OrbStack** sekali hingga engine berstatus aktif.

---

## Tahap 2 — Instalasi Aplikasi

```bash
cd ~
git clone https://github.com/afrahman23/whatsapp-ollama-bot
cd whatsapp-ollama-bot
cp .env.sample .env
docker compose up -d --build
```

Pastikan container berjalan dengan `docker ps`:

```bash
docker ps
```

```text
CONTAINER ID   IMAGE                             COMMAND                  CREATED         STATUS         PORTS                      NAMES
e3c7e074753f   whatsapp-ollama-group-bot:local   "docker-entrypoint.s…"   9 seconds ago   Up 9 seconds   127.0.0.1:3000->3000/tcp   wa-group-bot
```

Buka **`http://localhost:3000/`** → langsung ke **Panel 2** dan scan **QR code** dari HP yang dikhususkan untuk WA bot. *(Opsional cek log: `docker compose logs -f`.)*

---

## Tahap 3 — Panduan Web Dashboard

### Panel 1 & 2 — Ollama, Model Lokal, Koneksi WA & Header

Klik ikon **⚙️** di kanan atas untuk membuka pop-up **Konfigurasi Tunggal (`.env`)**, lalu klik **🔄 Restart Bot WA** setiap kali selesai mengubah `.env`.

![Header, Panel 1 Auto-Deteksi Ollama, dan Panel 2 Koneksi WhatsApp](./assets/dash1-2.png)

### Panel 3 — Auto-Deteksi Grup WA Bot

Klik **🔍 Deteksi Grup ID**, pastikan role bot pada grup target adalah **Admin ✅**, lalu klik **Pilih** hingga berstatus **✔ Aktif**.

![Panel 3 Auto-Deteksi Grup WA Bot](./assets/dash3.png)

### Panel 4a — File Event & Tag Grup Otomatis (`YYYYMMDD_event#ke`)

Gunakan penamaan file `pembayaran_YYYYMMDD_event#ke.csv` (contoh: `pembayaran_20261227_futsal#1.csv` → `Event '#futsal 1, tanggal 27 Desember 2026'`). Pilih file tersedia di `./data_pembayaran/` atau unggah CSV baru.

![Panel 4a File Event dan Tag Grup Otomatis](./assets/dash4a.png)

### Panel 4b — Testing Operator WA, Checklist Approved & Preview List Kosong

Uji format pesan terlebih dahulu ke **Nomor Operator WA** (`🧪 Test ke Operator WA`). Jika sudah sesuai, centang persetujuan lalu klik **✅ Approved & Kirim ke Grup**.

![Panel 4b Testing Operator WA, Approved Grup, dan Preview List Kosong](./assets/dash4b.png)

### Panel 5 — Kontrol Anggota (`/lunas`, `/hapus`, `/refund`)

Kelola status pembayaran anggota dengan konfirmasi password admin (`.env`). Tombol `/lunas` menerbitkan invoice & memasukkan nama ke daftar resmi, `/hapus` membatalkan dengan batas refund 3×24 jam, dan `/refund` menandai pengembalian dana selesai.

![Panel 5 Kontrol Anggota](./assets/dash5.png)

### Contoh Hasil Chat WhatsApp (`qwen3:8b`)

![Contoh hasil chat WhatsApp dengan bot Ollama qwen3:8b](./assets/wa-chat.jpg)

---

## Fitur Penjaga Grup (Timestamp, Typo & Validasi Data)

Bot bertindak sebagai penjaga daftar hadir di grup target berdasarkan data resmi CSV dan *timestamp* WhatsApp. Penolakan atau status pembayaran dikirim **japri** (tidak di-broadcast ke grup agar privasi anggota terjaga).

| Skenario Input di Grup | Tindakan di Grup (Bersih) | Notifikasi Japri |
| :--- | :--- | :--- |
| **Typo huruf / nama pendek unik** (`6. Jong` → `Jong un`, `LUNAS`) | Dinormalisasi ke `6. Jong un` (tanpa duplikat) | *Tidak ada teguran belum bayar* |
| **Nama terlewat saat copas** (`Prabowo` hilang) | Dikembalikan otomatis ke `6. Prabowo` sesuai *timestamp* | *Tidak ada* |
| **Salah urutan & huruf kecil** (`3. prabowo`) | Dikembalikan ke urutan asli `6. Prabowo` + kapitalisasi rapi | *Tidak ada* |
| **Status bukan `LUNAS`** (`mahatir` / `Netanyahu` / `Prabowo` refunded) | Dihapus dari list grup (tanpa menyebut alasan di grup) | Pesan tegas sesuai status: `BATAL_PENDING_REFUND`, `BELUM`, atau `REFUNDED` |
| **Ambigu (≥2 cocok) / tidak ada di CSV** | Tidak dimasukkan ke list resmi | Diminta tulis nama lengkap sesuai data resmi |

### Contoh Hasil Uji Nyata (`30/12/2026`)

Grup WhatsApp (urutan *timestamp* & kapitalisasi otomatis terkoreksi):

```text
# Input menyelip + typo huruf kecil (10.08.58)
1. Trump
2. Xi Jinping
3. prabowo
4. Macron
5. Pedro Sanchez
6. Jong un

# Balasan otomatis bot (10.09.23)
Event '#futsal 1, tanggal 27 Desember 2026'
1. Trump
2. Xi Jinping
3. Macron
4. Pedro Sanchez
5. Jong un
6. Prabowo
```

Pesan japri (hanya ke anggota/pengirim, tegas sesuai status CSV):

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

## Referensi Variabel `.env` Utama

| Variabel | Contoh Nilai | Keterangan |
| :--- | :--- | :--- |
| `OLLAMA_HOST` | `localhost` *(otomatis `host.docker.internal` di Docker)* | Host server Ollama lokal |
| `OLLAMA_PORT` | `11434` | Port API Ollama lokal |
| `OLLAMA_MODEL` | `qwen3:8b` | Nama model LLM aktif |
| `TARGET_GROUP_ID` | `120363432531973140@g.us` | ID grup WA yang dipantau bot |
| `ACTIVE_EVENT` | `20261227_futsal#1` | Kode event aktif (`YYYYMMDD_event#ke`) |
| `CSV_FILE` | `./data_pembayaran/pembayaran_20261227_futsal#1.csv` | Lokasi file CSV pembayaran aktif |
| `AUTHORIZED_ADMINS` | `08119988105` | Nomor WA admin untuk perintah `/lunas` |
| `OPERATOR_WA` | `08119988105` | Nomor tujuan testing kirim list kosong |
| `REFUND_DEADLINE_HOURS` | `72` | Batas waktu refund (3×24 jam) |
| `DASHBOARD_PASSWORD` | `ganti-password-anda` | Password konfirmasi aksi admin & reset event |

---

## Menghentikan & Merawat Layanan

```bash
docker compose ps
docker compose down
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
