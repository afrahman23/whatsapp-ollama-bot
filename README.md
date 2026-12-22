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
node_modules/
auth_info/
.DS_Store
```

## Keterbatasan Versi Basic & Rencana Pengembangan

Versi ini sengaja dibuat minimal dan belum memiliki:

- Riwayat percakapan (*conversation memory*) — setiap pesan diproses terpisah tanpa konteks pesan sebelumnya.
- Dukungan pesan media (gambar, dokumen, *voice note*) dan chat grup.
- Konfigurasi melalui file `.env` (URL, model, *whitelist*, *system prompt*).
- Integrasi lanjutan (*function calling*, RAG/knowledge base, atau *workflow* bisnis).

---

*Dokumentasi ini mencakup implementasi versi basic sebelum pengembangan fitur tambahan.*
# whatsapp-ollama-bot
