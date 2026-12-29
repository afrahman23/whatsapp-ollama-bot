require('dotenv').config();
const express = require('express');
const QRCode = require('qrcode');
const fs = require('fs');
const path = require('path');
const { bacaDataCsv, simpanDataCsv } = require('./verifikasi-pembayaran');
const {
    DATA_DIR,
    ensureDataDir,
    parseEventCode,
    getActiveEventConfig,
    listAvailableEventFiles,
    sanitizeCsvFilename,
    buildBlankRegistrationList
} = require('./event-helper');

const app = express();
const PORT = process.env.WEB_PORT || 3000;
const ENV_PATH = path.join(__dirname, '.env');
const QR_PATH = path.join(__dirname, 'qr_latest.txt');
const STATUS_PATH = path.join(__dirname, 'wa_status.json');
const LOG_PATH = path.resolve(__dirname, process.env.LOG_FILE || './bot.log');
const STATE_PATH = path.resolve(__dirname, process.env.STATE_FILE || './state_daftar_grup.json');
const GROUPS_PATH = path.join(__dirname, 'groups_cache.json');
const CMD_QUEUE_FILE = path.join(__dirname, 'command_queue.json');
const RESTART_SIGNAL = path.join(__dirname, '.restart_bot');
const TEMPLATES_PATH = path.join(DATA_DIR, 'blank_list_templates.json');

app.use(express.json({ limit: '5mb' }));
ensureDataDir();

function getEnvValue(key, def = '') {
    if (!fs.existsSync(ENV_PATH)) return def;
    const m = fs.readFileSync(ENV_PATH, 'utf8').match(new RegExp('^' + key + '=(.*)$', 'm'));
    return m ? m[1].trim() : def;
}

function updateEnvValue(key, value) {
    let envText = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8') : '';
    const regex = new RegExp('^' + key + '=.*$', 'm');
    envText = regex.test(envText) ? envText.replace(regex, key + '=' + value) : envText + '\n' + key + '=' + value + '\n';
    fs.writeFileSync(ENV_PATH, envText);
}

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'dashboard.html')));

app.get('/api/detect-ollama', async (req, res) => {
    const host = process.env.OLLAMA_HOST || getEnvValue('OLLAMA_HOST', 'localhost');
    const port = process.env.OLLAMA_PORT || getEnvValue('OLLAMA_PORT', '11434');
    try {
        const controller = new AbortController();
        setTimeout(() => controller.abort(), 2000);
        const r = await fetch('http://' + host + ':' + port + '/api/tags', { signal: controller.signal });
        const data = await r.json();
        return res.json({ online: true, baseUrl: 'http://' + host + ':' + port, host, port, models: (data.models || []).map(m => m.name) });
    } catch {
        return res.json({ online: false, baseUrl: 'http://' + host + ':' + port, models: [] });
    }
});

function readQueue() {
    if (!fs.existsSync(CMD_QUEUE_FILE)) return [];
    try {
        const d = JSON.parse(fs.readFileSync(CMD_QUEUE_FILE, 'utf8'));
        return Array.isArray(d) ? d : [];
    } catch { return []; }
}

function writeQueue(queue) {
    const content = JSON.stringify(queue, null, 2);
    const tmpPath = CMD_QUEUE_FILE + '.tmp';
    try {
        fs.writeFileSync(tmpPath, content);
        fs.renameSync(tmpPath, CMD_QUEUE_FILE);
    } catch (e) {
        if (e.code === 'EBUSY' || e.code === 'EXDEV' || e.code === 'EPERM') {
            fs.writeFileSync(CMD_QUEUE_FILE, content);
            try { fs.unlinkSync(tmpPath); } catch {}
        } else {
            throw e;
        }
    }
}

// Kirim sinyal ke bot-group.js aktif untuk menyinkronkan ulang daftar grup
app.post('/api/detect-groups', async (req, res) => {
    const requestedAt = Date.now();
    const queue = readQueue();
    queue.push({ action: 'sync_groups', requestedAt });
    writeQueue(queue);

    // Tunggu maksimal 5 detik hingga bot memproses antrean sync_groups
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
        await new Promise(r => setTimeout(r, 250));
        const masihAda = readQueue().some(c => c.action === 'sync_groups' && c.requestedAt === requestedAt);
        if (!masihAda) break;
    }

    const groups = fs.existsSync(GROUPS_PATH) ? JSON.parse(fs.readFileSync(GROUPS_PATH, 'utf8')) : [];
    if (groups.length > 0) {
        return res.json({ ok: true, msg: '✅ Ditemukan ' + groups.length + ' grup WhatsApp!', groups });
    }
    return res.json({ ok: false, msg: '⚠️ Daftar grup masih kosong. Pastikan QR WhatsApp sudah ter-scan & bot terhubung.' });
});

app.post('/api/restart-bot', (req, res) => {
    fs.writeFileSync(RESTART_SIGNAL, String(Date.now()));
    res.json({ ok: true, msg: '🔄 Sinyal restart dikirim! Bot akan menyala ulang dalam 2 detik.' });
});

function normWaNumber(raw) {
    if (!raw) return '';
    let n = String(raw).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    if (n.startsWith('0')) n = '62' + n.slice(1);
    return n;
}

function getDefaultOperatorPhone() {
    const op = getEnvValue('OPERATOR_WA', '');
    if (op) return op;
    const admins = getEnvValue('AUTHORIZED_ADMINS', '');
    return admins.split(',')[0]?.trim() || '';
}

function getEventTemplateKey(cfg) {
    return (cfg && cfg.eventCode) || path.basename((cfg && cfg.csvPath) || 'pembayaran.csv');
}

function readBlankTemplates() {
    if (!fs.existsSync(TEMPLATES_PATH)) return {};
    try {
        const d = JSON.parse(fs.readFileSync(TEMPLATES_PATH, 'utf8'));
        return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
    } catch { return {}; }
}

function buildActiveBlankList() {
    const cfg = getActiveEventConfig();
    const members = bacaDataCsv();
    const slotCount = members.length > 0 ? members.length : 5;
    const fallbackLabel = path.basename(cfg.csvPath || 'pembayaran.csv');
    const defaultText = buildBlankRegistrationList(cfg, fallbackLabel, slotCount);
    const templateKey = getEventTemplateKey(cfg);
    const templates = readBlankTemplates();
    const saved = typeof templates[templateKey] === 'string' && templates[templateKey].trim()
        ? templates[templateKey]
        : null;
    return {
        cfg,
        templateKey,
        slotCount,
        defaultText,
        isCustom: Boolean(saved),
        text: saved || defaultText
    };
}

async function getWaConnectionSnapshot() {
    const hasQr = fs.existsSync(QR_PATH);
    const qrDataUrl = hasQr
        ? await QRCode.toDataURL(fs.readFileSync(QR_PATH, 'utf8'), { width: 260, margin: 2 })
        : null;
    let waStatus = {
        status: hasQr ? 'qr' : 'disconnected',
        info: hasQr ? 'Menunggu scan QR code...' : 'Belum ada status aktif dari bot-group.js.',
        updatedAt: ''
    };
    if (fs.existsSync(STATUS_PATH)) {
        try {
            waStatus = JSON.parse(fs.readFileSync(STATUS_PATH, 'utf8'));
        } catch {}
    }
    return {
        connected: waStatus.status === 'connected' && !hasQr,
        waStatus: waStatus.status,
        waStatusInfo: waStatus.info || '',
        waStatusUpdatedAt: waStatus.updatedAt || '',
        qrDataUrl
    };
}

app.get('/api/qr-status', async (req, res) => {
    try {
        res.json(await getWaConnectionSnapshot());
    } catch (e) {
        res.status(500).json({ connected: false, waStatus: 'error', waStatusInfo: e.message, qrDataUrl: null });
    }
});

app.get('/api/state', async (req, res) => {
    const waSnap = await getWaConnectionSnapshot();
    const groups = fs.existsSync(GROUPS_PATH) ? JSON.parse(fs.readFileSync(GROUPS_PATH, 'utf8')) : [];
    const envContent = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8') : '';
    const stateJson = fs.existsSync(STATE_PATH) ? fs.readFileSync(STATE_PATH, 'utf8') : '{}';
    const logs = fs.existsSync(LOG_PATH) ? fs.readFileSync(LOG_PATH, 'utf8').split('\n').slice(-25).join('\n') : 'Menunggu aktivitas...';
    const activeEvent = getActiveEventConfig();
    const eventFiles = listAvailableEventFiles();
    const blankInfo = buildActiveBlankList();
    res.json({
        ...waSnap,
        groups,
        activeGroupId: getEnvValue('TARGET_GROUP_ID', ''),
        activeModel: getEnvValue('OLLAMA_MODEL', 'qwen3:8b'),
        batasJam: Number(getEnvValue('REFUND_DEADLINE_HOURS', '72')),
        operatorPhone: getDefaultOperatorPhone(),
        activeEvent,
        activeBlankListPreview: blankInfo.text,
        activeBlankListDefault: blankInfo.defaultText,
        activeBlankListIsCustom: blankInfo.isCustom,
        activeBlankListKey: blankInfo.templateKey,
        eventFiles,
        members: bacaDataCsv(),
        envContent,
        stateJson,
        logs
    });
});

app.get('/api/events', (req, res) => {
    res.json({
        ok: true,
        activeEvent: getActiveEventConfig(),
        eventFiles: listAvailableEventFiles()
    });
});

app.post('/api/upload-event', (req, res) => {
    const { filename, content, activate = true, sendToGroup = false, approved = false } = req.body;
    const safeName = sanitizeCsvFilename(filename);
    if (!safeName) {
        return res.status(400).json({ ok: false, msg: '⚠️ Nama file tidak valid. Gunakan file .csv tanpa spasi/simbol berbahaya (contoh: pembayaran_20261227_futsal#1.csv).' });
    }
    if (typeof content !== 'string' || !content.trim()) {
        return res.status(400).json({ ok: false, msg: '⚠️ Isi file CSV kosong.' });
    }

    ensureDataDir();
    const normalizedContent = content.replace(/\r\n/g, '\n');
    const fullPath = path.join(DATA_DIR, safeName);
    const relPath = './data_pembayaran/' + safeName;
    fs.writeFileSync(fullPath, normalizedContent);

    const parsed = parseEventCode(safeName);
    if (activate) {
        if (parsed.valid) {
            updateEnvValue('ACTIVE_EVENT', parsed.eventCode);
            updateEnvValue('DEFAULT_LIST_TAG', parsed.baseTag);
            process.env.ACTIVE_EVENT = parsed.eventCode;
            process.env.DEFAULT_LIST_TAG = parsed.baseTag;
        }
        updateEnvValue('CSV_FILE', relPath);
        process.env.CSV_FILE = relPath;
    }

    const barisData = normalizedContent.split('\n').filter(l => l.trim()).length - 1;
    const slotCount = barisData > 0 ? barisData : 5;
    const blankListPreview = buildBlankRegistrationList(parsed, safeName, slotCount);

    let blankListSent = false;
    const targetGroupId = getEnvValue('TARGET_GROUP_ID', '');
    if (sendToGroup && approved && targetGroupId) {
        const queue = readQueue();
        queue.push({
            action: 'send_blank_list',
            groupId: targetGroupId,
            targetJid: targetGroupId,
            isTest: false,
            eventCode: parsed.eventCode || safeName,
            text: blankListPreview,
            requestedAt: Date.now()
        });
        writeQueue(queue);
        blankListSent = true;
    }

    const preview = parsed.valid ? ` → Tag grup: ${parsed.header}` : ' (⚠️ format belum sesuai YYYYMMDD_event#ke)';
    const infoKirim = blankListSent
        ? ' • List pendaftaran kosong (APPROVED) masuk antrean kirim ke grup WA!'
        : (sendToGroup && !targetGroupId
            ? ' • TARGET_GROUP_ID belum diset sehingga list belum dikirim ke grup.'
            : ' • Silakan test ke nomor operator WA atau centang & klik "Approved & Kirim ke Grup".');
    res.json({
        ok: true,
        filename: safeName,
        relPath,
        parsed,
        blankListSent,
        blankListPreview,
        activeEvent: getActiveEventConfig(),
        eventFiles: listAvailableEventFiles(),
        msg: `✅ File "${safeName}" berhasil diupload${activate ? ' & diaktifkan' : ''}${preview}.${infoKirim}`
    });
});

app.post('/api/save-blank-template', (req, res) => {
    const rawText = typeof req.body.text === 'string' ? req.body.text.replace(/\r\n/g, '\n').trimEnd() : '';
    if (!rawText.trim()) {
        return res.status(400).json({ ok: false, msg: '⚠️ Teks list pendaftaran kosong tidak boleh kosong.' });
    }
    const info = buildActiveBlankList();
    const cfg = info.cfg;
    if (cfg && cfg.valid) {
        const lower = rawText.toLowerCase();
        const hasTag = (cfg.displayTag && lower.includes(cfg.displayTag.toLowerCase()))
            || (cfg.baseTag && lower.includes(cfg.baseTag.toLowerCase()));
        if (!hasTag) {
            return res.status(400).json({
                ok: false,
                msg: `⚠️ Teks wajib tetap memuat #tag event (${cfg.displayTag || cfg.baseTag}) agar bot bisa mendeteksi list di grup.`
            });
        }
    }
    ensureDataDir();
    const templates = readBlankTemplates();
    templates[info.templateKey] = rawText;
    writeJsonSafe(TEMPLATES_PATH, templates);
    res.json({
        ok: true,
        templateKey: info.templateKey,
        isCustom: true,
        text: rawText,
        defaultText: info.defaultText,
        msg: `✅ Teks broadcast disimpan ke data_pembayaran/blank_list_templates.json (${info.templateKey})!`
    });
});

app.post('/api/reset-blank-template', (req, res) => {
    const info = buildActiveBlankList();
    const templates = readBlankTemplates();
    const existed = Object.prototype.hasOwnProperty.call(templates, info.templateKey);
    if (existed) {
        delete templates[info.templateKey];
        ensureDataDir();
        writeJsonSafe(TEMPLATES_PATH, templates);
    }
    res.json({
        ok: true,
        templateKey: info.templateKey,
        isCustom: false,
        text: info.defaultText,
        defaultText: info.defaultText,
        msg: `↩️ Teks broadcast "${info.templateKey}" direset ke format default (#tag event).`
    });
});

app.post('/api/send-blank-list', (req, res) => {
    const { mode, operatorPhone, approved } = req.body;
    const { cfg, text } = buildActiveBlankList();
    const eventCode = cfg.eventCode || path.basename(cfg.csvPath || 'event');

    if (mode === 'operator') {
        const rawPhone = (operatorPhone || getDefaultOperatorPhone() || '').trim();
        const normalized = normWaNumber(rawPhone);
        if (normalized.length < 10) {
            return res.status(400).json({ ok: false, msg: '⚠️ Nomor WA operator tidak valid (minimal 10 digit, contoh: 08119988105).' });
        }
        updateEnvValue('OPERATOR_WA', rawPhone);
        process.env.OPERATOR_WA = rawPhone;
        const targetJid = normalized + '@s.whatsapp.net';

        const queue = readQueue();
        queue.push({
            action: 'send_blank_list',
            targetJid,
            isTest: true,
            eventCode,
            text,
            requestedAt: Date.now()
        });
        writeQueue(queue);
        return res.json({
            ok: true,
            targetJid,
            blankListPreview: text,
            msg: `🧪 Test list pendaftaran kosong masuk antrean kirim ke WA operator (${rawPhone})!`
        });
    }

    if (mode === 'group') {
        if (approved !== true) {
            return res.status(400).json({ ok: false, msg: '⚠️ Centang persetujuan dan klik tombol Approved sebelum mengirim ke grup WA.' });
        }
        const targetGroupId = getEnvValue('TARGET_GROUP_ID', '');
        if (!targetGroupId) {
            return res.status(400).json({ ok: false, msg: '⚠️ TARGET_GROUP_ID belum diset di .env.' });
        }
        const queue = readQueue();
        queue.push({
            action: 'send_blank_list',
            groupId: targetGroupId,
            targetJid: targetGroupId,
            isTest: false,
            eventCode,
            text,
            requestedAt: Date.now()
        });
        writeQueue(queue);
        return res.json({
            ok: true,
            targetJid: targetGroupId,
            blankListPreview: text,
            msg: `✅ Approved! List pendaftaran kosong masuk antrean kirim ke grup WA (${targetGroupId}).`
        });
    }

    return res.status(400).json({ ok: false, msg: '⚠️ Mode pengiriman tidak dikenali.' });
});

app.post('/api/select-event', (req, res) => {
    const { relPath, filename } = req.body;
    const files = listAvailableEventFiles();
    const chosen = files.find(f => (relPath && f.relPath === relPath) || (filename && f.filename === filename));
    if (!chosen) {
        return res.status(404).json({ ok: false, msg: '⚠️ File event tidak ditemukan.' });
    }

    if (chosen.valid) {
        updateEnvValue('ACTIVE_EVENT', chosen.eventCode);
        updateEnvValue('DEFAULT_LIST_TAG', chosen.baseTag);
        process.env.ACTIVE_EVENT = chosen.eventCode;
        process.env.DEFAULT_LIST_TAG = chosen.baseTag;
    } else {
        updateEnvValue('ACTIVE_EVENT', '');
        process.env.ACTIVE_EVENT = '';
    }
    updateEnvValue('CSV_FILE', chosen.relPath);
    process.env.CSV_FILE = chosen.relPath;

    const preview = chosen.valid ? ` → ${chosen.header}` : ' (file legacy tanpa kode tanggal)';
    res.json({
        ok: true,
        activeEvent: getActiveEventConfig(),
        eventFiles: listAvailableEventFiles(),
        msg: `✅ Event aktif diganti ke "${chosen.filename}"${preview}. Klik "Restart Bot WA" untuk menyinkronkan bot.`
    });
});

app.post('/api/save-env', (req, res) => {
    if (typeof req.body.envData === 'string') fs.writeFileSync(ENV_PATH, req.body.envData.replace(/\r\n/g, '\n'));
    res.json({ ok: true, msg: '✅ Konfigurasi .env disimpan! Klik "Restart Bot" untuk menerapkan.' });
});

app.post('/api/set-env-key', (req, res) => {
    const { updates } = req.body;
    if (updates && typeof updates === 'object') {
        for (const [k, v] of Object.entries(updates)) updateEnvValue(k, v);
    }
    res.json({ ok: true, msg: '✅ Pengaturan diperbarui ke .env! Klik "Restart Bot" untuk menerapkan.' });
});

function writeJsonSafe(filePath, data) {
    const content = JSON.stringify(data, null, 2);
    const tmpPath = filePath + '.tmp';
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

app.post('/api/reset-state', (req, res) => {
    const { tag, groupId, password } = req.body;
    if (password !== getEnvValue('DASHBOARD_PASSWORD', 'admin123')) {
        return res.status(403).json({ ok: false, msg: '⛔ Password Admin salah!' });
    }
    const targetTag = typeof tag === 'string' ? tag.trim() : '';
    const targetGroup = (typeof groupId === 'string' && groupId.trim()) ? groupId.trim() : getEnvValue('TARGET_GROUP_ID', '');
    if (!targetTag || !targetGroup) {
        return res.status(400).json({ ok: false, msg: '⚠️ Grup atau tag event yang akan direset tidak valid.' });
    }

    let state = {};
    if (fs.existsSync(STATE_PATH)) {
        try { state = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')); } catch {}
    }

    let deletedKeys = [];
    if (state[targetGroup] && typeof state[targetGroup] === 'object') {
        if (targetTag === '__ALL__') {
            deletedKeys = Object.keys(state[targetGroup]);
            state[targetGroup] = {};
        } else {
            const lower = targetTag.toLowerCase();
            for (const key of Object.keys(state[targetGroup])) {
                const item = state[targetGroup][key];
                const keyLower = key.toLowerCase();
                const tagLower = (item && item.tag ? String(item.tag) : '').toLowerCase();
                if (keyLower === lower || (tagLower && tagLower === lower)) {
                    delete state[targetGroup][key];
                    deletedKeys.push(key);
                }
            }
        }
        writeJsonSafe(STATE_PATH, state);
    }

    const queue = readQueue();
    queue.push({ action: 'reset_state', groupId: targetGroup, tag: targetTag, requestedAt: Date.now() });
    writeQueue(queue);

    const label = targetTag === '__ALL__' ? 'SEMUA EVENT' : targetTag;
    res.json({
        ok: true,
        deletedKeys,
        msg: '🧹 Event "' + label + '" berhasil direset (' + deletedKeys.length + ' list dibersihkan) & disinkronkan ke bot!'
    });
});

app.post('/api/save-csv', (req, res) => {
    const { records, password } = req.body;
    if (password !== getEnvValue('DASHBOARD_PASSWORD', 'admin123')) {
        return res.status(403).json({ ok: false, msg: '⛔ Password Admin salah!' });
    }
    if (!Array.isArray(records)) {
        return res.status(400).json({ ok: false, msg: '⚠️ Data CSV tidak valid.' });
    }
    const allowedStatus = new Set(['BELUM', 'LUNAS', 'BATAL', 'BATAL_PENDING_REFUND', 'REFUNDED']);
    const now = String(Math.floor(Date.now() / 1000));
    const cleaned = records
        .map(r => {
            const nama = String(r.nama || '').trim();
            if (!nama) return null;
            const rawStatus = String(r.status || 'BELUM').trim().toUpperCase();
            const status = allowedStatus.has(rawStatus) ? rawStatus : 'BELUM';
            let waktuBatal = String(r.waktuBatal || '').trim();
            if (status === 'BELUM' || status === 'LUNAS' || status === 'BATAL') {
                waktuBatal = '';
            } else if (status === 'BATAL_PENDING_REFUND' && !waktuBatal) {
                waktuBatal = now;
            }
            return {
                nama,
                status,
                noWa: String(r.noWa || '').trim(),
                noAnggota: String(r.noAnggota || '-').trim() || '-',
                kelas: String(r.kelas || '-').trim() || '-',
                noInv: String(r.noInv || '').trim(),
                waktuBatal
            };
        })
        .filter(Boolean);

    simpanDataCsv(cleaned);

    // Sinkronkan state_daftar_grup.json: hapus peserta yang statusnya sudah bukan LUNAS
    const lunasSet = new Set(cleaned.filter(r => r.status === 'LUNAS').map(r => r.nama.toLowerCase()));
    if (fs.existsSync(STATE_PATH)) {
        try {
            const state = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
            let stateChanged = false;
            for (const gid of Object.keys(state)) {
                if (!state[gid] || typeof state[gid] !== 'object') continue;
                for (const key of Object.keys(state[gid])) {
                    const list = state[gid][key];
                    if (!list || !Array.isArray(list.entries)) continue;
                    const before = list.entries.length;
                    list.entries = list.entries.filter(e => lunasSet.has(String(e.name || '').trim().toLowerCase()));
                    if (list.entries.length < before) stateChanged = true;
                }
            }
            if (stateChanged) writeJsonSafe(STATE_PATH, state);
        } catch {}
    }

    res.json({
        ok: true,
        members: bacaDataCsv(),
        msg: '✅ Data CSV berhasil disimpan (' + cleaned.length + ' anggota) & disinkronkan ke state list!'
    });
});

app.post('/api/action', (req, res) => {
    const { action, nama, password } = req.body;
    if (password !== getEnvValue('DASHBOARD_PASSWORD', 'admin123')) {
        return res.status(403).json({ ok: false, msg: '⛔ Password Admin salah!' });
    }
    if (!action || typeof nama !== 'string' || !nama.trim()) {
        return res.status(400).json({ ok: false, msg: '⚠️ Aksi atau nama anggota tidak valid.' });
    }
    const queue = readQueue();
    queue.push({ action, nama: nama.trim(), requestedAt: Date.now() });
    writeQueue(queue);
    res.json({ ok: true, msg: '✅ Perintah /' + action + ' untuk "' + nama.trim() + '" masuk antrean bot!' });
});

const WEB_HOST = process.env.WEB_HOST || '127.0.0.1';
app.listen(PORT, WEB_HOST, () => console.log('🌐 Web Dashboard aktif di http://localhost:' + PORT));
