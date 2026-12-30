require('dotenv').config();
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } = require('@whiskeysockets/baileys');
const pino = require('pino');
const qrcodeTerminal = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');
const { cekStatusLunas, filterDanJapriBelumBayar, prosesPerintahLunas, eksekusiLunas, tandaiBatalPendingRefund, kirimJapriPembatalan, eksekusiRefund } = require('./verifikasi-pembayaran');
const { getActiveEventConfig, parseEventCode } = require('./event-helper');

const OLLAMA_URL = `http://${process.env.OLLAMA_HOST || 'localhost'}:${process.env.OLLAMA_PORT || 11434}/api/chat`;
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen3:8b';
const TARGET_GROUP_ID = (process.env.TARGET_GROUP_ID || '').trim();
const DEFAULT_LIST_TAG = (process.env.DEFAULT_LIST_TAG || '#futsal').toLowerCase();
const STATE_FILE = path.resolve(__dirname, process.env.STATE_FILE || './state_daftar_grup.json');
const LOG_FILE = path.resolve(__dirname, process.env.LOG_FILE || './bot.log');
const QR_FILE = path.join(__dirname, 'qr_latest.txt');
const STATUS_FILE = path.join(__dirname, 'wa_status.json');
const GROUPS_FILE = path.join(__dirname, 'groups_cache.json');
const CMD_QUEUE_FILE = path.join(__dirname, 'command_queue.json');

let stateDaftar = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) : {};
let processingQueue = Promise.resolve();
let activeSock = null;
let isConnected = false;
let isProcessingCmdQueue = false;
let cmdQueueTimer = null;
let reconnectTimer = null;

function tulisLog(pesan) {
    const waktu = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Jakarta' });
    const baris = `[${waktu}] ${pesan}`;
    console.log(baris);
    fs.appendFileSync(LOG_FILE, baris + '\n');
}

function tulisStatusWa(status, info = '') {
    try {
        tulisJsonAtomik(STATUS_FILE, { status, info, updatedAt: new Date().toISOString() });
    } catch {}
}

function bersihkanAuthInfo() {
    const authDir = path.join(__dirname, 'auth_info');
    if (!fs.existsSync(authDir)) return;
    // Hapus isinya saja agar folder bind-mount Docker tidak putus
    for (const entry of fs.readdirSync(authDir)) {
        fs.rmSync(path.join(authDir, entry), { recursive: true, force: true });
    }
}

const simpanState = () => tulisJsonAtomik(STATE_FILE, stateDaftar);

function tulisJsonAtomik(filePath, data) {
    const content = JSON.stringify(data, null, 2);
    const tmpPath = `${filePath}.tmp`;
    try {
        fs.writeFileSync(tmpPath, content);
        fs.renameSync(tmpPath, filePath);
    } catch (e) {
        if (e.code === 'EBUSY' || e.code === 'EXDEV' || e.code === 'EPERM') {
            fs.writeFileSync(filePath, content);
            try { fs.unlinkSync(tmpPath); } catch {}
        } else {
            throw e;
        }
    }
}

function isBotAdminInMeta(sock, meta) {
    const botJid = sock.user?.id ? sock.user.id.split(':')[0] + '@s.whatsapp.net' : '';
    const botLid = sock.user?.lid ? sock.user.lid.split(':')[0] + '@lid' : '';
    const bot = (meta.participants || []).find(p =>
        (botJid && (p.id === botJid || p.phoneNumber === botJid)) ||
        (botLid && (p.id === botLid || p.lid === botLid))
    );
    return Boolean(bot && (bot.admin === 'admin' || bot.admin === 'superadmin'));
}

async function sinkronDaftarGrup(sock) {
    try {
        const groups = await sock.groupFetchAllParticipating();
        const hasil = Object.entries(groups).map(([id, meta]) => ({
            id,
            subject: meta.subject || id,
            isAdmin: isBotAdminInMeta(sock, meta)
        }));
        tulisJsonAtomik(GROUPS_FILE, hasil);
        tulisLog(`📋 [GRUP] Sinkronisasi selesai: ${hasil.length} grup disimpan ke groups_cache.json`);
        return hasil;
    } catch (e) {
        tulisLog(`❌ [GRUP] Gagal menyinkronkan daftar grup: ${e.message}`);
        return [];
    }
}

function getDefaultListInfo() {
    const cfg = getActiveEventConfig();
    if (cfg.valid) {
        return {
            key: cfg.eventCode,
            tag: cfg.displayTag,
            title: cfg.header,
            header: cfg.header,
            eventCode: cfg.eventCode,
            tanggalIndo: cfg.tanggalIndo
        };
    }
    return {
        key: DEFAULT_LIST_TAG,
        tag: DEFAULT_LIST_TAG,
        title: 'daftar hadir futsal',
        header: ''
    };
}

function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function deteksiTargetList(text) {
    if (!/\b1\.\s*\S+/m.test(text)) return null;
    const cfg = getActiveEventConfig();

    if (cfg.valid) {
        const headerRe = new RegExp(`event?\\s+'${escapeRegex(cfg.displayTag)}(?:\\s*,|')`, 'i');
        const exactTagRe = new RegExp(`${escapeRegex(cfg.displayTag)}(?![a-z0-9_-])`, 'i');
        const baseTagOtherNumRe = new RegExp(`${escapeRegex(cfg.baseTag)}\\s+(\\d+)`, 'i');
        const baseTagRe = new RegExp(`${escapeRegex(cfg.baseTag)}(?![a-z0-9_-])`, 'i');

        const otherMatch = text.match(baseTagOtherNumRe);
        const matchesOtherNumber = otherMatch && cfg.eventNumber && otherMatch[1] !== cfg.eventNumber;

        if (headerRe.test(text) || exactTagRe.test(text) || (!matchesOtherNumber && baseTagRe.test(text))) {
            return {
                key: cfg.eventCode,
                tag: cfg.displayTag,
                title: cfg.header,
                header: cfg.header,
                eventCode: cfg.eventCode,
                tanggalIndo: cfg.tanggalIndo
            };
        }
    }

    const evenHeaderMatch = text.match(/event?\s+'(#[a-z0-9-]+(?:\s+\d+)?)(?:\s*,\s*tanggal\s+([^']+))?'/i);
    if (evenHeaderMatch) {
        const displayTag = evenHeaderMatch[1].trim().toLowerCase();
        const header = evenHeaderMatch[0].trim();
        return {
            key: displayTag,
            tag: displayTag,
            title: header,
            header
        };
    }

    const tagMatch = text.match(/(#[a-z0-9_-]{2,30})/i);
    if (tagMatch) {
        const tag = tagMatch[1].toLowerCase();
        return { key: tag, tag, title: '', header: '' };
    }

    return null;
}

function hapusNamaDariState(groupId, namaTarget) {
    const lower = namaTarget.trim().toLowerCase();
    const grupState = stateDaftar[groupId];
    if (!grupState) return { removed: false, updatedTaggedLists: [] };

    let removed = false;
    const updatedTaggedLists = [];
    for (const [key, listData] of Object.entries(grupState)) {
        if (!listData || !Array.isArray(listData.entries)) continue;
        const sebelum = listData.entries.length;
        listData.entries = listData.entries.filter(e => (e.name || '').trim().toLowerCase() !== lower);
        if (listData.entries.length < sebelum) {
            removed = true;
            if (listData.tag || listData.header || key.startsWith('#')) updatedTaggedLists.push(listData);
        }
    }
    if (removed) simpanState();
    return { removed, updatedTaggedLists };
}

function bacaQueue() {
    if (!fs.existsSync(CMD_QUEUE_FILE)) return [];
    try {
        const data = JSON.parse(fs.readFileSync(CMD_QUEUE_FILE, 'utf8'));
        return Array.isArray(data) ? data : [];
    } catch { return []; }
}

function hapusDariQueue(itemSelesai) {
    const current = bacaQueue();
    const doneKeys = new Set(itemSelesai.map(c => `${c.action}:${c.nama || ''}:${c.tag || ''}:${c.eventCode || ''}:${c.requestedAt || ''}`));
    const sisa = current.filter(c => !doneKeys.has(`${c.action}:${c.nama || ''}:${c.tag || ''}:${c.eventCode || ''}:${c.requestedAt || ''}`));
    tulisJsonAtomik(CMD_QUEUE_FILE, sisa);
}

function resetEventDariState(groupId, tagTarget) {
    if (!groupId || !stateDaftar[groupId]) return [];
    if (tagTarget === '__ALL__') {
        const deleted = Object.keys(stateDaftar[groupId]);
        stateDaftar[groupId] = {};
        simpanState();
        return deleted;
    }
    const lower = tagTarget.trim().toLowerCase();
    const deleted = [];
    for (const key of Object.keys(stateDaftar[groupId])) {
        const item = stateDaftar[groupId][key];
        const keyLower = key.toLowerCase();
        const tagLower = (item?.tag || '').toLowerCase();
        if (keyLower === lower || (tagLower && tagLower === lower)) {
            delete stateDaftar[groupId][key];
            deleted.push(key);
        }
    }
    if (deleted.length) simpanState();
    return deleted;
}

async function prosesPerintahDashboard(sock, cmd) {
    const action = (cmd.action || '').toLowerCase();
    const nama = (cmd.nama || '').trim();
    const nowTs = Math.floor(Date.now() / 1000);
    const jam = new Date(nowTs * 1000).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta' });

    if (action === 'sync_groups') {
        await sinkronDaftarGrup(sock);
        return;
    }

    if (action === 'send_blank_list') {
        const targetJid = (cmd.targetJid || cmd.groupId || TARGET_GROUP_ID || '').trim();
        const teks = typeof cmd.text === 'string' ? cmd.text.trimEnd() : '';
        if (!targetJid || !teks) {
            tulisLog('⚠️ [DASHBOARD /send_blank_list] Tujuan WA atau teks list kosong tidak valid.');
            return;
        }
        await sock.sendMessage(targetJid, { text: teks });
        if (cmd.isTest) {
            tulisLog(`🧪 [DASHBOARD /test] List pendaftaran kosong (TEST) dikirim ke operator ${targetJid} (${cmd.eventCode || 'event'}).`);
        } else {
            tulisLog(`📨 [DASHBOARD /approved] List pendaftaran kosong dikirim ke grup ${targetJid} (${cmd.eventCode || 'event'}).`);
        }
        return;
    }

    if (action === 'reset_state') {
        const gid = (cmd.groupId || TARGET_GROUP_ID || '').trim();
        const tag = (cmd.tag || '').trim();
        if (!gid || !tag) return;
        const deleted = resetEventDariState(gid, tag);
        tulisLog(`🧹 [DASHBOARD /reset] Event "${tag === '__ALL__' ? 'SEMUA EVENT' : tag}" pada grup ${gid} direset (${deleted.length} list dihapus).`);
        return;
    }

    if (!nama) return;

    if (action === 'lunas') {
        const hasil = await eksekusiLunas(sock, nama, null);
        if (!hasil.success) {
            tulisLog(`❌ [DASHBOARD /lunas] ${hasil.error}`);
            return;
        }
        if (TARGET_GROUP_ID) {
            const defList = getDefaultListInfo();
            stateDaftar[TARGET_GROUP_ID] = stateDaftar[TARGET_GROUP_ID] || {};
            stateDaftar[TARGET_GROUP_ID][defList.key] = stateDaftar[TARGET_GROUP_ID][defList.key] || {
                tag: defList.tag, title: defList.title, header: defList.header, entries: []
            };
            const list = stateDaftar[TARGET_GROUP_ID][defList.key];
            if (defList.header) list.header = defList.header;
            if (!list.entries.some(e => e.name.toLowerCase() === hasil.anggota.nama.toLowerCase())) {
                list.entries.push({ name: hasil.anggota.nama, timestamp: nowTs });
                list.entries.sort((a, b) => a.timestamp - b.timestamp);
                simpanState();
            }
        }
        tulisLog(`🧾 [DASHBOARD /lunas] ${hasil.anggota.nama} (Inv: ${hasil.anggota.noInv}) — kwitansi dikirim japri.`);
        return;
    }

    if (action === 'hapus') {
        const hasil = tandaiBatalPendingRefund(nama);
        if (!hasil.success) {
            tulisLog(`❌ [DASHBOARD /hapus] ${hasil.error}`);
            return;
        }
        const dmHasil = await kirimJapriPembatalan(sock, hasil.anggota, hasil.perluRefund);
        const { removed, updatedTaggedLists } = TARGET_GROUP_ID
            ? hapusNamaDariState(TARGET_GROUP_ID, hasil.anggota.nama)
            : { removed: false, updatedTaggedLists: [] };

        if (TARGET_GROUP_ID && removed) {
            const defList = getDefaultListInfo();
            const listUtama = updatedTaggedLists[0] || stateDaftar[TARGET_GROUP_ID]?.[defList.key];
            if (listUtama) {
                await sock.sendMessage(TARGET_GROUP_ID, { text: formatDaftarResmi(listUtama) });
            }
        }
        const statusLabel = hasil.perluRefund ? 'BATAL_PENDING_REFUND' : 'BATAL (tanpa refund)';
        tulisLog(`🗑️ [DASHBOARD /hapus] ${hasil.anggota.nama} ditandai ${statusLabel} (${dmHasil.detail}, dihapus dari list: ${removed}).`);
        return;
    }

    if (action === 'refund') {
        const hasil = await eksekusiRefund(sock, nama);
        if (!hasil.success) {
            tulisLog(`❌ [DASHBOARD /refund] ${hasil.error}`);
            return;
        }
        const { removed } = TARGET_GROUP_ID
            ? hapusNamaDariState(TARGET_GROUP_ID, hasil.anggota.nama)
            : { removed: false };
        tulisLog(`💸 [DASHBOARD /refund] ${hasil.anggota.nama} telah REFUNDED — bukti refund dikirim japri (dihapus dari list: ${removed}).`);
    }
}

async function cekAntreanDashboard() {
    if (!isConnected || !activeSock || isProcessingCmdQueue) return;
    const queue = bacaQueue();
    if (!queue.length) return;

    isProcessingCmdQueue = true;
    try {
        for (const cmd of queue) {
            try {
                await prosesPerintahDashboard(activeSock, cmd);
            } catch (e) {
                tulisLog(`❌ [QUEUE] Gagal proses "${cmd.action}": ${e.message}`);
            }
        }
        hapusDariQueue(queue);
    } finally {
        isProcessingCmdQueue = false;
    }
}

async function cekAdminGrupTarget(sock, chatId) {
    if (!TARGET_GROUP_ID || chatId !== TARGET_GROUP_ID) return { allowed: false };
    try {
        const meta = await sock.groupMetadata(chatId);
        return isBotAdminInMeta(sock, meta)
            ? { allowed: true, groupName: meta.subject }
            : { allowed: false };
    } catch { return { allowed: false }; }
}

function bersihkanTeksCopasBot(raw) {
    return raw
        .replace(/^⚠️\s*\*Koreksi Urutan Admin[\s\S]*?terverifikasi:\s*/i, '')
        .replace(/^✅\s*\*Pembayaran Terverifikasi[\s\S]*?daftar:\s*/i, '')
        .trim();
}

async function ekstrakListDenganQwen(pesan) {
    const res = await fetch(OLLAMA_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            model: OLLAMA_MODEL,
            stream: false,
            think: false,
            format: 'json',
            options: { temperature: 0 },
            messages: [
                { role: 'system', content: 'Ekstrak judul dan nama peserta list WA ke JSON murni: {"title": "judul tanpa titik koma/hashtag", "names": ["Nama1", "Nama2"]}. Hapus nomor urut. Abaikan tanggal/angka pada header "Even/Event \'...\'" dan baris nomor kosong.' },
                { role: 'user', content: pesan }
            ]
        })
    });
    const data = await res.json();
    tulisLog(`📊 [AI] Model: ${data.model} | Token In: ${data.prompt_eval_count || 0} | Token Out: ${data.eval_count || 0}`);
    return JSON.parse(data.message.content);
}

function formatDaftarResmi(listData) {
    if (listData.header) {
        if (!listData.entries.length) return `${listData.header}\n(Belum ada peserta terverifikasi)`;
        return `${listData.header}\n` + listData.entries.map((e, i) => `${i + 1}. ${e.name}`).join('\n');
    }
    if (!listData.entries.length) return `${listData.tag}\n${listData.title};\n(Belum ada peserta terverifikasi)`;
    return `${listData.tag}\n${listData.title};\n` + listData.entries.map((e, i) => `${i + 1}. ${e.name}`).join('\n');
}

async function prosesPesanMasuk(sock, chatId, msg, text, ts) {
    const isGroup = chatId.endsWith('@g.us');

    const lunasMatch = text.trim().match(/^\/lunas\s+(.+)$/i);
    if (lunasMatch) {
        if (isGroup && !(await cekAdminGrupTarget(sock, chatId)).allowed) return;
        const hasil = await prosesPerintahLunas(sock, msg, lunasMatch[1]);
        if (!hasil.success) return;

        const defList = getDefaultListInfo();
        stateDaftar[TARGET_GROUP_ID] = stateDaftar[TARGET_GROUP_ID] || {};
        stateDaftar[TARGET_GROUP_ID][defList.key] = stateDaftar[TARGET_GROUP_ID][defList.key] || {
            tag: defList.tag, title: defList.title, header: defList.header, entries: []
        };

        const list = stateDaftar[TARGET_GROUP_ID][defList.key];
        if (defList.header) list.header = defList.header;
        if (!list.entries.some(e => e.name.toLowerCase() === hasil.anggota.nama.toLowerCase())) {
            list.entries.push({ name: hasil.anggota.nama, timestamp: ts });
            list.entries.sort((a, b) => a.timestamp - b.timestamp);
            simpanState();
        }
        tulisLog(`🧾 [LUNAS] ${hasil.anggota.nama} (Inv: ${hasil.anggota.noInv}) masuk ke ${defList.header || defList.tag} — kwitansi dikirim japri.`);
        return;
    }

    if (!isGroup || !(await cekAdminGrupTarget(sock, chatId)).allowed) return;

    const targetList = deteksiTargetList(text);
    if (!targetList) return;

    const listKey = targetList.key;
    const listTag = targetList.tag;
    const bersih = bersihkanTeksCopasBot(text);
    const parsed = await ekstrakListDenganQwen(bersih);
    if (!parsed?.names?.length) return;

    stateDaftar[chatId] = stateDaftar[chatId] || {};
    stateDaftar[chatId][listKey] = stateDaftar[chatId][listKey] || {
        tag: listTag,
        title: (targetList.title || parsed.title || `daftar ${listTag.slice(1)}`).trim(),
        header: targetList.header || '',
        entries: []
    };

    const listData = stateDaftar[chatId][listKey];
    if (targetList.header) listData.header = targetList.header;

    // Bersihkan peserta yang status CSV-nya sudah bukan LUNAS (mis. REFUNDED / BATAL / BELUM)
    const sebelumPrune = listData.entries.length;
    listData.entries = listData.entries.filter(e => cekStatusLunas(e.name));
    const prunedCount = sebelumPrune - listData.entries.length;
    if (prunedCount > 0) {
        tulisLog(`🧹 [SYNC] ${prunedCount} peserta non-LUNAS dibersihkan dari list ${listData.header || listTag}.`);
    }

    const existing = new Set(listData.entries.map(e => e.name.toLowerCase()));
    const baru = parsed.names.map(n => n.trim()).filter(n => n && !existing.has(n.toLowerCase()));

    const labelList = listData.header
        ? listData.header
        : (listData.title.toLowerCase().includes(listTag.toLowerCase()) ? listData.title : `${listData.title} (${listTag})`);
    const { namaLolos, namaDitolak, normalisasiLogs, alasanLog, dmLogs } = await filterDanJapriBelumBayar(
        sock,
        msg,
        labelList,
        baru,
        existing
    );
    if (dmLogs && dmLogs.length) tulisLog(`📩 [JAPRI] ${dmLogs.join(' | ')}`);
    for (const nama of namaLolos) {
        if (existing.has(nama.toLowerCase())) continue;
        existing.add(nama.toLowerCase());
        listData.entries.push({ name: nama, timestamp: ts });
    }

    listData.entries.sort((a, b) => a.timestamp - b.timestamp);
    simpanState();

    const resmi = formatDaftarResmi(listData);
    if (bersih.replace(/\s+/g, ' ').trim().toLowerCase() !== resmi.replace(/\s+/g, ' ').trim().toLowerCase()) {
        const parts = [];
        if (normalisasiLogs && normalisasiLogs.length) parts.push(`Normalisasi nama: ${normalisasiLogs.join(', ')}`);
        if (alasanLog && alasanLog.length) parts.push(`Ditolak: ${alasanLog.join(', ')}`);
        const alasan = parts.length ? parts.join(' | ') : 'Urutan atau nama sebelumnya disesuaikan.';
        await sock.sendMessage(chatId, { text: resmi });
        tulisLog(`🛠️ [KOREKSI] List ${listData.header || listTag} diperbarui (${alasan})`);
    } else {
        tulisLog(`✅ [VALID] List ${listData.header || listTag} sesuai urutan timestamp.`);
    }
}

async function startBot() {
    tulisStatusWa('connecting', 'Menghubungkan ke WhatsApp...');
    const { state, saveCreds } = await useMultiFileAuthState('auth_info');
    let waVersion = undefined;
    try {
        const { version } = await fetchLatestBaileysVersion();
        waVersion = version;
    } catch (e) {
        tulisLog(`⚠️ [WA] Gagal ambil versi terbaru Baileys (${e.message}), memakai versi bawaan.`);
    }
    const sock = makeWASocket({
        ...(waVersion ? { version: waVersion } : {}),
        browser: Browsers.ubuntu('Chrome'),
        auth: state,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false
    });

    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
        if (qr) {
            const tmpQr = `${QR_FILE}.tmp`;
            fs.writeFileSync(tmpQr, qr);
            fs.renameSync(tmpQr, QR_FILE);
            tulisStatusWa('qr', 'Menunggu scan QR code...');
            tulisLog('📱 QR Code baru tersedia. Silakan scan lewat Terminal atau Web Panel.');
            qrcodeTerminal.generate(qr, { small: true });
        }
        if (connection === 'close') {
            activeSock = null;
            isConnected = false;
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            const isLoggedOut = statusCode === DisconnectReason.loggedOut;
            tulisLog(`⚠️ Koneksi WA terputus (code: ${statusCode ?? 'unknown'}). Reconnect: ${!isLoggedOut}`);
            if (isLoggedOut) {
                tulisStatusWa('logged_out', 'Sesi WA dilepas dari HP. Membersihkan sesi lama & membuat QR baru...');
                if (fs.existsSync(QR_FILE)) fs.unlinkSync(QR_FILE);
                bersihkanAuthInfo();
                tulisLog('🧹 [AUTH] Sesi lama di auth_info/ dibersihkan otomatis. Membuat QR baru...');
                if (reconnectTimer) clearTimeout(reconnectTimer);
                reconnectTimer = setTimeout(startBot, 1500);
            } else {
                tulisStatusWa('reconnecting', `Koneksi terputus (code: ${statusCode ?? 'unknown'}), mencoba menghubungkan ulang...`);
                if (reconnectTimer) clearTimeout(reconnectTimer);
                reconnectTimer = setTimeout(startBot, 3000);
            }
        } else if (connection === 'open') {
            activeSock = sock;
            isConnected = true;
            if (fs.existsSync(QR_FILE)) fs.unlinkSync(QR_FILE);
            tulisStatusWa('connected', 'WhatsApp terhubung');
            if (TARGET_GROUP_ID) {
                const evCfg = getActiveEventConfig();
                const labelEvent = evCfg.valid ? evCfg.header : DEFAULT_LIST_TAG;
                tulisLog(`✅ WhatsApp terhubung! Memantau grup ${TARGET_GROUP_ID} | Event: ${labelEvent}`);
            } else {
                tulisLog('⚠️ WhatsApp terhubung, tetapi TARGET_GROUP_ID belum diset di .env. Pilih grup dari Dashboard!');
            }
            await sinkronDaftarGrup(sock);
        }
    });

    if (!cmdQueueTimer) {
        cmdQueueTimer = setInterval(() => {
            cekAntreanDashboard().catch(e => tulisLog(`❌ [QUEUE] Error: ${e.message}`));
        }, 1000);
    }

    sock.ev.on('messages.upsert', ({ messages, type }) => {
        if (type !== 'notify') return;
        const sorted = [...messages].sort((a, b) => Number(a.messageTimestamp) - Number(b.messageTimestamp));
        for (const msg of sorted) {
            if (!msg.message || msg.key.fromMe) continue;
            const chatId = msg.key.remoteJid;
            const text = msg.message.conversation || msg.message.extendedTextMessage?.text;
            if (!text || chatId === 'status@broadcast') continue;
            const ts = Number(msg.messageTimestamp) || Math.floor(Date.now() / 1000);
            processingQueue = processingQueue.then(() => prosesPesanMasuk(sock, chatId, msg, text, ts)).catch(e => tulisLog(`❌ Error: ${e.message}`));
        }
    });
}
startBot();
