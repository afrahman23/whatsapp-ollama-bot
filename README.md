# WhatsApp Ollama Bot (Basic)

Implementasi dasar bot WhatsApp lokal yang terhubung ke [Ollama](https://ollama.com/) dengan model **Qwen 3 (`qwen3:8b`)** menggunakan [`@whiskeysockets/baileys`](https://github.com/WhiskeySockets/Baileys).

Versi ini berfungsi sebagai *baseline* sebelum menambahkan fitur lanjutan sesuai kebutuhan (*use case*).

## Preview Hasil Chat

![Contoh hasil chat WhatsApp dengan bot Ollama qwen3:8b](images/wa-chat.jpg)

## Mengapa `@whiskeysockets/baileys`?

- Berjalan langsung di atas **WebSocket murni** (protokol WhatsApp Web).
- **Tidak membutuhkan** Chrome, Chromium, Puppeteer, maupun Rosetta di Apple Silicon.
- Ringan dan mudah dijalankan berdampingan dengan LLM lokal.

## Alur Kerja

```mermaid
flowchart LR
    WA["WhatsApp User (DM)"] -->|"Pesan teks"| B["bot.js (Baileys WebSocket)"]
    B -->|"POST /api/chat"| O["Ollama Lokal (qwen3:8b)"]
    O -->|"Balasan (think: false)"| B
    B -->|"Send quoted reply"| WA
```

## Fitur Versi Basic

- Koneksi WhatsApp via QR code di terminal (`qrcode-terminal`) dan penyimpanan sesi di `auth_info/`.
- *Auto-reconnect* otomatis jika koneksi terputus (kecuali *logged out*).
- Membalas pesan pribadi (*direct message*) secara *quoted reply*.
- Mengabaikan pesan dari diri sendiri (`fromMe`), grup (`@g.us`), dan *status broadcast* (`status@broadcast`).
- Opsi *whitelist* pengirim melalui `ALLOWED_NUMBERS`.
- Mode non-streaming (`stream: false`) dengan `think: false` agar respons lebih cepat dan langsung ke jawaban.
- Pesan *fallback* jika Ollama lokal tidak merespons.

## Struktur Folder

```text
whatsapp-ollama-bot/
├── bot.js              # Entry point bot WhatsApp <-> Ollama
├── package.json        # Dependensi Node.js
├── package-lock.json
├── images/
│   └── wa-chat.jpg     # Screenshot hasil uji coba chat WhatsApp
├── auth_info/          # Sesi login WhatsApp (dibuat otomatis, JANGAN di-commit)
└── node_modules/       # Paket npm (JANGAN di-commit)
```

## Prasyarat

- **Node.js** 18+ (diperlukan untuk global `fetch`; diuji di `v24.14.1` dan `npm 11.11.0`).
- **Ollama** terpasang dan berjalan di `http://localhost:11434`.
- Model `qwen3:8b` sudah diunduh di Ollama.

## Instalasi & Menjalankan

1. **Unduh model Qwen 3** (jika belum tersedia):

   ```bash
   ollama pull qwen3:8b
   ```

2. **Install dependensi**:

   ```bash
   npm install @whiskeysockets/baileys pino qrcode-terminal
   ```

   *(Atau cukup `npm install` jika sudah ada `package.json`.)*

3. **Jalankan bot**:

   ```bash
   node bot.js
   ```

4. **Tautkan perangkat WhatsApp**:
   Scan QR code yang tampil di terminal melalui WhatsApp di ponsel: **Settings → Linked Devices → Link a Device**.

## Konfigurasi Dasar

Konfigurasi berada langsung di dalam [`bot.js`](bot.js):

| Variabel / Opsi | Default | Keterangan |
| :--- | :--- | :--- |
| `OLLAMA_URL` | `http://localhost:11434/api/chat` | Endpoint API chat Ollama lokal |
| `ALLOWED_NUMBERS` | `[]` | Array JID pengirim yang diizinkan (kosong = semua DM diterima) |
| `model` | `'qwen3:8b'` | Nama model Ollama yang digunakan |
| `stream` | `false` | Menunggu jawaban lengkap sebelum dikirim ke WhatsApp |
| `think` | `false` | Menonaktifkan output *reasoning/thinking* agar balasan ringkas |
| `system` prompt | `'Kamu adalah asisten WhatsApp yang ringkas dan membantu.'` | Instruksi peran dasar asisten |

> **Catatan `ALLOWED_NUMBERS`:** Pada versi terbaru WhatsApp/Baileys, pengirim dapat terbaca dengan format LID (contoh: `229687032815679@lid`), bukan hanya `@s.whatsapp.net`. Gunakan JID persis seperti yang tampil di log terminal `Pesan dari <jid>: ...`.

## Hasil Uji Coba

Diuji pada **MacBook Air M4 (16 GB RAM)** dengan hasil sukses.

### Log Terminal (`node bot.js`)

```text
$ node bot.js

Scan QR code ini di WhatsApp (Settings -> Linked Devices):

✅ WhatsApp terhubung ke Ollama (qwen3:8b)!
Pesan dari 229687032815679@lid: Hai
Pesan dari 229687032815679@lid: Kamu siapa?
```

### Status Model Berjalan (`ollama ps`)

```text
$ ollama ps
NAME        ID              SIZE      PROCESSOR    CONTEXT    RUNNER      UNTIL
qwen3:8b    500a1f067a9f    5.6 GB    100% GPU     4096       llamacpp    3 minutes from now
```

Model `qwen3:8b` berjalan **100% GPU** dengan penggunaan memori sekitar **5.6 GB** dan *context window* **4096**.

## Menghentikan Model & Ollama

Untuk melepas RAM/GPU setelah pengujian selesai:

1. **Cek daftar model**:

   ```bash
   ollama list
   ```

   ```text
   NAME        ID              SIZE      MODIFIED
   qwen3:8b    500a1f067a9f    5.2 GB    30 hours ago
   ```

2. **Hentikan model dan proses Ollama**:

   ```bash
   ollama stop qwen3:8b
   killall Ollama ollama 2>/dev/null || true
   ```

3. **Verifikasi Ollama benar-benar berhenti**:

   ```bash
   # 1. Cek port 11434 (harus muncul "Connection refused")
   curl -sS http://127.0.0.1:11434

   # 2. Pastikan tidak ada proses Ollama tersisa (harus kosong)
   pgrep -x -i ollama
   ```

   Output yang diharapkan dari `curl`:

   ```text
   curl: (7) Failed to connect to 127.0.0.1 port 11434 after 1 ms: Couldn't connect to server
   ```

## Catatan Keamanan Git

Folder `auth_info/` menyimpan kredensial sesi WhatsApp aktif dan **tidak boleh** di-push ke GitHub. Pastikan menambahkan `.gitignore` sebelum commit:

```gitignore
.env
node_modules/
auth_info/
.DS_Store
```

> File template yang di-commit ke GitHub adalah `.env.sample`. File `.env` berisi konfigurasi/kredensial lokal sehingga diabaikan oleh `.gitignore`.

## Keterbatasan Versi Basic & Rencana Pengembangan

Versi ini sengaja dibuat minimal dan belum memiliki:

- Riwayat percakapan (*conversation memory*) — setiap pesan diproses terpisah tanpa konteks pesan sebelumnya.
- Dukungan pesan media (gambar, dokumen, *voice note*) dan chat grup.
- Konfigurasi melalui file `.env` (URL, model, *whitelist*, *system prompt*).
- Integrasi lanjutan (*function calling*, RAG/knowledge base, atau *workflow* bisnis).

---

*Dokumentasi ini mencakup implementasi versi basic sebelum pengembangan fitur tambahan.*
# whatsapp-ollama-bot


---

## Fitur Baru: `bot-group.js` & `state_daftar_grup.json`

Pengembangan lanjutan untuk menjaga urutan daftar hadir di grup WhatsApp secara otomatis berdasarkan *timestamp* pesan WhatsApp menggunakan sistem tag pagar (`#...`), terhubung ke modul [`verifikasi-pembayaran.js`](verifikasi-pembayaran.js) dan Web Dashboard ([`web-dashboard.js`](web-dashboard.js)).

### Peran Komponen Baru

- **`bot-group.js`**: Bot pemantau grup target sebagai Admin. Menggunakan **`qwen3:8b`** untuk mengekstrak judul dan daftar nama dari pesan list WhatsApp, mengoreksi urutan jika tidak sesuai *timestamp*, memantau metrik token bawaan Ollama, menyinkronkan daftar grup ke `groups_cache.json`, serta memproses antrean perintah dashboard (`command_queue.json`: `sync_groups`, `/lunas`, `/hapus`, `/refund`).
- **`state_daftar_grup.json`**: Menyimpan urutan *timestamp* WhatsApp per grup dan per list (contoh: `#futsal` / `daftar hadir futsal`) agar bot dapat memutuskan kapan harus mengirim koreksi pesan.
- **Metrik Token Ollama**: Setiap ekstraksi list mencatat log dari respons JSON bawaan API Ollama:
  - `data.model` — nama model aktif (contoh: `qwen3:8b`).
  - `prompt_eval_count` — jumlah token input (*prompt*).
  - `eval_count` — jumlah token output (*completion*).

### Deteksi ID Grup untuk Variabel Environment (`.env`)

Jalankan skrip berikut untuk membaca ID grup dari sesi WhatsApp bot (`auth_info/`):

```bash
cd ~/lab/whatsapp-ollama-bot
node -e '
const { default: makeWASocket, useMultiFileAuthState } = require("@whiskeysockets/baileys");
const pino = require("pino");

(async () => {
    const { state } = await useMultiFileAuthState("auth_info");
    const sock = makeWASocket({ auth: state, logger: pino({ level: "silent" }) });

    sock.ev.on("connection.update", async ({ connection }) => {
        if (connection === "open") {
            const groups = await sock.groupFetchAllParticipating();
            console.log("\n=== DAFTAR GRUP WHATSAPP BOT ===");
            for (const [id, meta] of Object.entries(groups)) {
                console.log(`Nama Grup : ${meta.subject}`);
                console.log(`ID Grup   : ${id}`);
                console.log("--------------------------------");
            }
            process.exit(0);
        }
    });
})();
'
```

Output:

```text
=== DAFTAR GRUP WHATSAPP BOT ===
Nama Grup : Grup A
ID Grup   : 120363432531973140@g.us
--------------------------------
```

Masukkan hasil ID grup ke file `.env` agar dibaca oleh skrip utama `bot-group.js`:

```env
TARGET_GROUP_ID=120363432531973140@g.us
DEFAULT_LIST_TAG=#futsal
STATE_FILE=./state_daftar_grup.json
```

### Hasil Uji Koreksi List (`daftar hadir futsal`)

```text
✅ bot-group.js terhubung ke http://localhost:11434/api/chat & memantau "Grup A" sebagai Admin!
✅ List "daftar hadir futsal" di "Grup A" valid.
✅ List "daftar hadir futsal" di "Grup A" valid.
🛠️ Koreksi dikirim ke "Grup A":
daftar hadir futsal;
1. Trump
2. Xi Jinping
3. Prabowo
🛠️ Koreksi dikirim ke "Grup A":
daftar hadir futsal;
1. Trump
2. Xi Jinping
3. Prabowo
4. Macron
🛠️ Koreksi dikirim ke "Grup A":
daftar hadir futsal;
1. Trump
2. Xi Jinping
3. Prabowo
4. Macron
5. Jong un
🛠️ Koreksi dikirim ke "Grup A":
daftar hadir futsal;
1. Trump
2. Xi Jinping
3. Prabowo
4. Macron
5. Jong un
6. Mahatir
```

### Contoh Isi `state_daftar_grup.json` (`daftar hadir futsal`)

```json
{
  "120363432531973140@g.us": {
    "daftar hadir futsal": {
      "title": "daftar hadir futsal",
      "entries": [
        { "name": "Trump", "timestamp": 1798151439 },
        { "name": "Xi Jinping", "timestamp": 1798151501 },
        { "name": "Prabowo", "timestamp": 1798151524 },
        { "name": "Macron", "timestamp": 1798152168 },
        { "name": "Jong un", "timestamp": 1798152236 },
        { "name": "Mahatir", "timestamp": 1798153081 }
      ]
    }
  }
}
```

### Pengembangan `bot.js` → `bot-group.js` dalam 1 Container (`docker-compose.yaml` + OrbStack)

Versi lanjutan ini menggabungkan **`bot-group.js`** dan **`web-dashboard.js`** dalam satu perintah (`npm start`) dan satu Docker image yang berjalan via **OrbStack** di MacBook, sementara model **Qwen (`qwen3:8b`)** tetap berjalan lokal di Ollama laptop.

```mermaid
flowchart LR
    U["User / Admin (Browser)"] -->|"http://localhost:3000"| C["Container: wa-group-bot\n(start.js: bot-group.js + web-dashboard.js)"]
    WA["WhatsApp Group"] <-->|"WebSocket (Baileys)"| C
    C -->|"http://host.docker.internal:11434/api/chat"| O["Ollama Lokal di MacBook\n(qwen3:8b)"]
```

#### File `docker-compose.yaml`

Disimpan di [`docker-compose.yaml`](docker-compose.yaml) (bersama [`Dockerfile`](Dockerfile) dan [`.dockerignore`](.dockerignore)):

```yaml
services:
  wa-group-bot:
    build: .
    image: whatsapp-ollama-group-bot:local
    container_name: wa-group-bot
    restart: unless-stopped
    ports:
      # Hanya dibuka di localhost Mac agar Dashboard tetap aman
      - "127.0.0.1:3000:3000"
    environment:
      # Menghubungkan container ke Ollama lokal yang berjalan di MacBook (OrbStack / Docker Desktop)
      OLLAMA_HOST: host.docker.internal
      OLLAMA_PORT: "11434"
      WEB_HOST: "0.0.0.0"
      TZ: Asia/Jakarta
    extra_hosts:
      - "host.docker.internal:host-gateway"
    volumes:
      - ./auth_info:/app/auth_info
      - ./.env:/app/.env
      - ./state_daftar_grup.json:/app/state_daftar_grup.json
      - ./pembayaran.csv:/app/pembayaran.csv
      - ./bot.log:/app/bot.log
      - ./groups_cache.json:/app/groups_cache.json
      - ./command_queue.json:/app/command_queue.json
```

#### Hasil Uji `npm start` + Web Dashboard (`http://localhost:3000/`)

```text
> start
> node start.js

🚀 Menjalankan bot-group.js...
🌐 Menjalankan web-dashboard.js...
🌐 Web Dashboard aktif di http://localhost:3000
[2026-12-26 16:04:29] ✅ WhatsApp terhubung! Memantau grup 120363432531973140@g.us
[2026-12-26 16:04:30] 📋 [GRUP] Sinkronisasi selesai: 1 grup disimpan ke groups_cache.json
[2026-12-26 16:05:12] 🗑️ [DASHBOARD /hapus] Mahatir ditandai BATAL_PENDING_REFUND (dihapus dari list: true).
[2026-12-26 16:07:37] 📊 [AI] Model: qwen3:8b | Token In: 170 | Token Out: 48
[2026-12-26 16:07:38] 🛠️ [KOREKSI] List #futsal diperbarui (Pendaftaran *Justin Trudeau* ditolak (belum bayar).)
🔄 Menerima sinyal restart dari Dashboard, me-restart bot-group.js...
🚀 Menjalankan bot-group.js...
[2026-12-26 16:08:35] ✅ WhatsApp terhubung! Memantau grup 120363432531973140@g.us
[2026-12-26 16:08:35] 📋 [GRUP] Sinkronisasi selesai: 1 grup disimpan ke groups_cache.json
```

#### Contoh Notifikasi Japri & Invoice Sample (`/lunas`)

Pesan japri saat status pembayaran bukan `LUNAS` (tanpa pengulangan tag event):

```text
Halo, pendaftaran Mahatir pada Event '#futsal 1, tanggal 27 Desember 2026' belum dapat diproses karena status pembayaran saat ini: BATAL_PENDING_REFUND.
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

#### To-Do Ringkas End User (Prasyarat: Ollama, `qwen3:8b`, & OrbStack Sudah Terinstal)

1. **Pastikan Ollama aktif** di MacBook (`http://localhost:11434`) dengan model `qwen3:8b` sudah terunduh (`ollama list`).
2. **Clone repo & siapkan file `.env`** dari template `.env.sample` (wajib sebelum menjalankan Docker Compose agar mount `./.env:/app/.env` tidak terbuat sebagai folder):
   ```bash
   git clone https://github.com/afrahman23/whatsapp-ollama-bot
   cd whatsapp-ollama-bot
   cp .env.sample .env
   ```
   *(Disarankan memakai `cp` untuk menyalin/rename `.env.sample` menjadi `.env` agar template `.env.sample` tetap utuh saat `git pull`. Sesuaikan isinya atau edit lewat Panel 5 Dashboard.)*
3. **Jalankan aplikasi** (pilih salah satu):
   - **Via OrbStack / Docker**: `docker compose up -d --build` (lihat log: `docker compose logs -f`)
   - **Tanpa Docker**: `npm start`
4. **Buka Dashboard** di browser: `http://localhost:3000/`.
5. **Siapkan koneksi dari panel Dashboard**:
   - **Panel 1 (Auto-Deteksi Ollama & Model)**: klik deteksi untuk memilih model lokal (`qwen3:8b`) → simpan ke `.env`.
   - **Panel 2 (Koneksi WA & Scan QR)**: klik *Refresh*, lalu scan QR jika belum terhubung.
   - **Panel 3 (Auto-Deteksi Grup WA Bot)**: klik **🔍 Deteksi Grup ID** → pastikan status **Admin ✅** → klik **Pilih**.
   - **Panel 5 (Konfigurasi `.env`)**: cek/ubah variabel tunggal bila perlu → klik **💾 Simpan .env**.
6. **Klik `🔄 Restart Bot`** di pojok kanan atas dashboard agar semua perubahan `.env` langsung aktif. Setelah itu pantau dan kelola grup lewat:
   - **Panel 4**: tombol **`/lunas`**, **`/hapus`** (batal), dan **`/refund`** (batas 3×24 jam).
   - **Panel 6**: pantau isi aktif `state_daftar_grup.json`.
   - **Panel 7**: pantau log bot & penggunaan token AI (`Token In` / `Token Out`).
