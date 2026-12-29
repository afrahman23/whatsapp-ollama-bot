require('dotenv').config();
const fs = require('fs');
const path = require('path');

const { getActiveEventConfig } = require('./event-helper');

const INVOICE_COUNTER_FILE = path.join(__dirname, 'invoice_counter.json');
const AUTH_DIR = path.join(__dirname, 'auth_info');

function getCsvFile() {
    return getActiveEventConfig().csvPath;
}

function normWa(val) {
    if (!val) return '';
    let n = String(val).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    return n.startsWith('0') ? '62' + n.slice(1) : n;
}

function getAllowedAdmins() {
    const raw = process.env.AUTHORIZED_ADMINS || '';
    const set = new Set();
    for (const item of raw.split(',')) {
        const phone = normWa(item.trim());
        if (!phone) continue;
        set.add(phone);
        const mapFile = path.join(AUTH_DIR, 'lid-mapping-' + phone + '.json');
        if (fs.existsSync(mapFile)) {
            try {
                const lid = JSON.parse(fs.readFileSync(mapFile, 'utf8'));
                if (lid) set.add(normWa(lid));
            } catch {}
        }
    }
    return set;
}

async function cekAdminBerwenang(sock, msg) {
    const allowed = getAllowedAdmins();
    if (!allowed.size) return false;
    const ids = [msg.key.participant, msg.key.participantAlt, msg.participant, msg.key.remoteJid, msg.key.remoteJidAlt].filter(Boolean);
    for (const id of ids) {
        if (allowed.has(normWa(id))) return true;
    }
    if (msg.key.remoteJid && msg.key.remoteJid.endsWith('@g.us')) {
        try {
            const meta = await sock.groupMetadata(msg.key.remoteJid);
            const sender = msg.key.participant || msg.participant;
            const m = meta.participants.find(p => p.id === sender || p.lid === sender);
            if (m && allowed.has(normWa(m.phoneNumber || m.jid || m.id))) return true;
        } catch {}
    }
    return false;
}

function generateNomorInvoice() {
    const prefix = process.env.INVOICE_PREFIX || 'XX';
    let last = Number(process.env.INVOICE_START) || 110;
    if (fs.existsSync(INVOICE_COUNTER_FILE)) {
        try {
            const d = JSON.parse(fs.readFileSync(INVOICE_COUNTER_FILE, 'utf8'));
            if (typeof d.lastNumber === 'number') last = d.lastNumber;
        } catch {}
    }
    const next = last + 1;
    fs.writeFileSync(INVOICE_COUNTER_FILE, JSON.stringify({ lastNumber: next }, null, 2));
    return prefix + next;
}

function bacaDataCsv() {
    const csvFile = getCsvFile();
    if (!fs.existsSync(csvFile)) return [];
    const lines = fs.readFileSync(csvFile, 'utf8').split(/\r?\n/).filter(l => l.trim());
    if (lines.length <= 1) return [];
    const sep = lines[0].includes(';') ? ';' : ',';
    return lines.slice(1).map(row => {
        const c = row.split(sep).map(s => s.trim().replace(/^"|"$/g, ''));
        return { nama: c[0] || '', status: c[1] || 'BELUM', noWa: c[2] || '', noAnggota: c[3] || '-', kelas: c[4] || '-', noInv: c[5] || '', waktuBatal: c[6] || '' };
    });
}

function cleanCsvField(val) {
    return String(val ?? '').replace(/[\r\n,]+/g, ' ').trim();
}

function simpanDataCsv(records) {
    const csvFile = getCsvFile();
    const header = 'nama,status,no_wa,no_anggota,kelas,no_inv,waktu_batal';
    const rows = records.map(r => [
        cleanCsvField(r.nama),
        cleanCsvField(r.status || 'BELUM').toUpperCase(),
        cleanCsvField(r.noWa),
        cleanCsvField(r.noAnggota || '-'),
        cleanCsvField(r.kelas || '-'),
        cleanCsvField(r.noInv),
        cleanCsvField(r.waktuBatal)
    ].join(','));
    fs.writeFileSync(csvFile, [header, ...rows].join('\n') + '\n');
}

function cekStatusLunas(nama) {
    const f = bacaDataCsv().find(r => r.nama.toLowerCase() === nama.trim().toLowerCase());
    return Boolean(f && f.status.toUpperCase() === 'LUNAS');
}

async function filterDanJapriBelumBayar(sock, msg, judulList, names) {
    const records = bacaDataCsv();
    const namaLolos = [], namaDitolak = [], dmLogs = [];
    const perTarget = new Map();
    const fallbackSender = msg.key.participantAlt || msg.key.participant || msg.participant;

    for (const raw of names) {
        const n = raw.trim();
        if (!n) continue;
        const rec = records.find(r => r.nama.toLowerCase() === n.toLowerCase());
        if (rec && rec.status.toUpperCase() === 'LUNAS') {
            namaLolos.push(n);
            continue;
        }
        namaDitolak.push(n);
        const no = rec ? normWa(rec.noWa) : '';
        const csvJid = no.length >= 10 ? no + '@s.whatsapp.net' : '';
        const targets = [];
        if (csvJid) targets.push(csvJid);
        if (fallbackSender && (!csvJid || (fallbackSender.endsWith('@s.whatsapp.net') && fallbackSender !== csvJid))) {
            targets.push(fallbackSender);
        }
        for (const t of targets) {
            if (!perTarget.has(t)) perTarget.set(t, []);
            perTarget.get(t).push(n);
        }
    }

    for (const [targetJid, listNama] of perTarget.entries()) {
        const teks = 'Halo, terkait pendaftaran *' + listNama.join(', ') + '* pada *' + judulList + '*:\n\nMohon maaf belum dapat terdaftar sebelum menyelesaikan pembayaran. Terima kasih.';
        try {
            await sock.sendMessage(targetJid, { text: teks });
            dmLogs.push(`DM terkirim → ${targetJid}`);
        } catch (e) {
            dmLogs.push(`DM gagal → ${targetJid} (${e.message})`);
            if (fallbackSender && targetJid !== fallbackSender) {
                try {
                    await sock.sendMessage(fallbackSender, { text: teks });
                    dmLogs.push(`DM fallback terkirim → ${fallbackSender}`);
                } catch (e2) {
                    dmLogs.push(`DM fallback gagal → ${fallbackSender} (${e2.message})`);
                }
            }
        }
    }
    return { namaLolos, namaDitolak, dmLogs };
}

function tglWIB() {
    const p = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(new Date());
    return p.find(x => x.type === 'day').value + '-' + p.find(x => x.type === 'month').value + '-' + p.find(x => x.type === 'year').value;
}

function buatTeksKwitansi(a) {
    const per = process.env.PERIODE_IURAN || 'IURAN 2026/2027(DESEMBER)';
    const nom = process.env.NOMINAL_IURAN || 'Rp150.000';
    const a1 = process.env.ADMIN_KONTAK_1 || '08xxx1xx';
    const a2 = process.env.ADMIN_KONTAK_2 || '08xxx2xx';
    const bt = String.fromCharCode(96).repeat(3);
    return '*SISTEM LAPORAN KEUANGAN*\n' + bt + 'INFORMASI PEMBAYARAN' + bt + '\n==========================\n\nTerima kasih, transaksi pembayaran anda telah kami terima, dengan rincian sebagai berikut:\n\n*Anngota:*\nNo      : ' + a.noAnggota + '\nNama  : ' + a.nama + '\nKelas   : ' + a.kelas + '\n\n*Transaksi:*\nNomor  Inv. : ' + bt + a.noInv + bt + '\nTanggal : ' + bt + tglWIB() + bt + '\nMetode : ' + bt + 'TRANSFER' + bt + '\nOperator : ' + bt + 'Administrator' + bt + '\n\n*Rincian Pembayaran:*\n• ' + per + ' ' + nom + '\n----------------------------------\n*Total Pembayaran: ' + nom + '*\n\n*Informasi Hubungi:*\n☎️ Admin 1: ' + bt + a1 + bt + '\n☎️ Admin 2: ' + bt + a2 + bt + '\n\nHormat kami,\n' + bt + 'Pengurus' + bt;
}

function buatTeksBuktiRefund(a) {
    const nom = process.env.NOMINAL_IURAN || 'Rp150.000';
    const bt = String.fromCharCode(96).repeat(3);
    return '*SISTEM LAPORAN KEUANGAN*\n' + bt + 'INFORMASI PENGEMBALIAN DANA (REFUND)' + bt + '\n==========================\n\nPengembalian dana pembatalan keikutsertaan telah diproses (dalam batas 3x24 jam):\n\n*Anggota:*\nNo      : ' + a.noAnggota + '\nNama  : ' + a.nama + '\nKelas   : ' + a.kelas + '\n\n*Transaksi Refund:*\nRef. Inv. : ' + bt + (a.noInv || '-') + bt + '\nTanggal : ' + bt + tglWIB() + bt + '\nStatus  : ' + bt + 'REFUNDED (SELESAI)' + bt + '\nNominal : *' + nom + '*\n\nHormat kami,\n' + bt + 'Pengurus' + bt;
}

async function eksekusiLunas(sock, namaTarget, fallbackJid) {
    const records = bacaDataCsv();
    const idx = records.findIndex(r => r.nama.toLowerCase() === namaTarget.trim().toLowerCase());
    if (idx === -1) return { success: false, error: 'Nama ' + namaTarget + ' tidak ditemukan di CSV.' };
    records[idx].status = 'LUNAS';
    records[idx].noInv = generateNomorInvoice();
    records[idx].waktuBatal = '';
    simpanDataCsv(records);
    const anggota = records[idx];
    const no = normWa(anggota.noWa);
    const tujuan = no.length >= 10 ? no + '@s.whatsapp.net' : fallbackJid;
    if (sock && tujuan) await sock.sendMessage(tujuan, { text: buatTeksKwitansi(anggota) });
    return { success: true, anggota };
}

function buatTeksPembatalan(a, perluRefund) {
    const batas = Number(process.env.REFUND_DEADLINE_HOURS) || 72;
    const bt = String.fromCharCode(96).repeat(3);
    const infoRefund = perluRefund
        ? '\nStatus  : ' + bt + 'BATAL (PENDING REFUND)' + bt + '\nRef. Inv. : ' + bt + (a.noInv || '-') + bt + '\nBatas Refund : ' + bt + batas + ' jam' + bt + '\n\nPengembalian dana dapat diproses dalam batas waktu ' + batas + ' jam.'
        : '\nStatus  : ' + bt + 'BATAL' + bt + '\n\nKarena belum ada pembayaran tercatat, tidak ada proses refund.';
    return '*INFORMASI PEMBATALAN KEIKUTSERTAAN*\n==========================\n\nHalo *' + a.nama + '*, pendaftaran Anda telah dibatalkan dan dihapus dari daftar peserta.' + infoRefund + '\n\nHormat kami,\n' + bt + 'Pengurus' + bt;
}

async function kirimJapriPembatalan(sock, anggota, perluRefund) {
    const no = normWa(anggota.noWa);
    if (sock && no.length >= 10) {
        try {
            await sock.sendMessage(no + '@s.whatsapp.net', { text: buatTeksPembatalan(anggota, perluRefund) });
        } catch {}
    }
}

function tandaiBatalPendingRefund(namaTarget) {
    const records = bacaDataCsv();
    const idx = records.findIndex(r => r.nama.toLowerCase() === namaTarget.trim().toLowerCase());
    if (idx === -1) return { success: false, error: 'Nama ' + namaTarget + ' tidak ditemukan di CSV.' };
    const prevStatus = (records[idx].status || '').toUpperCase();
    const perluRefund = prevStatus === 'LUNAS' || prevStatus === 'BATAL_PENDING_REFUND';
    const now = Math.floor(Date.now() / 1000);
    if (perluRefund) {
        records[idx].status = 'BATAL_PENDING_REFUND';
        if (prevStatus !== 'BATAL_PENDING_REFUND' || !records[idx].waktuBatal) {
            records[idx].waktuBatal = String(now);
        }
    } else {
        records[idx].status = 'BATAL';
        records[idx].waktuBatal = '';
    }
    simpanDataCsv(records);
    return {
        success: true,
        anggota: records[idx],
        perluRefund,
        waktuBatal: perluRefund ? Number(records[idx].waktuBatal) : null
    };
}

async function eksekusiRefund(sock, namaTarget) {
    const records = bacaDataCsv();
    const idx = records.findIndex(r => r.nama.toLowerCase() === namaTarget.trim().toLowerCase());
    if (idx === -1) return { success: false, error: 'Nama ' + namaTarget + ' tidak ditemukan di CSV.' };
    const anggota = records[idx];
    const status = (anggota.status || '').toUpperCase();
    if (status === 'REFUNDED') {
        return { success: false, error: anggota.nama + ' sudah pernah di-refund.' };
    }
    if (status !== 'BATAL_PENDING_REFUND' && status !== 'LUNAS') {
        return { success: false, error: 'Tidak dapat refund: status ' + anggota.nama + ' adalah ' + status + ' (belum bayar).' };
    }
    const batas = Number(process.env.REFUND_DEADLINE_HOURS) || 72;
    const now = Math.floor(Date.now() / 1000);
    if (anggota.waktuBatal && ((now - Number(anggota.waktuBatal)) / 3600) > batas) {
        return { success: false, error: 'Batas waktu refund 3x24 jam (' + batas + ' jam) telah terlewati.' };
    }
    records[idx].status = 'REFUNDED';
    simpanDataCsv(records);
    const no = normWa(anggota.noWa);
    if (sock && no.length >= 10) await sock.sendMessage(no + '@s.whatsapp.net', { text: buatTeksBuktiRefund(anggota) });
    return { success: true, anggota };
}

async function prosesPerintahLunas(sock, msg, namaTarget) {
    const pengirim = msg.key.participantAlt || msg.key.participant || msg.key.remoteJid;
    if (!(await cekAdminBerwenang(sock, msg))) {
        await sock.sendMessage(msg.key.remoteJid, { text: '⛔ Akses ditolak. Perintah /lunas hanya untuk Admin terdaftar.' }, { quoted: msg });
        return { success: false };
    }
    const res = await eksekusiLunas(sock, namaTarget, pengirim);
    if (!res.success) await sock.sendMessage(msg.key.remoteJid, { text: '❌ ' + res.error }, { quoted: msg });
    return res;
}

module.exports = { bacaDataCsv, simpanDataCsv, cekStatusLunas, filterDanJapriBelumBayar, prosesPerintahLunas, eksekusiLunas, tandaiBatalPendingRefund, kirimJapriPembatalan, eksekusiRefund };
