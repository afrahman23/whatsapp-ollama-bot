const fs = require('fs');
const path = require('path');

const BULAN_ID = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const DATA_DIR = path.join(__dirname, 'data_pembayaran');
const ENV_PATH = path.join(__dirname, '.env');

function ensureDataDir() {
    if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    return DATA_DIR;
}

function readEnvKeyLive(key, def = '') {
    if (fs.existsSync(ENV_PATH)) {
        const m = fs.readFileSync(ENV_PATH, 'utf8').match(new RegExp('^' + key + '=(.*)$', 'm'));
        if (m) return m[1].trim();
    }
    return (process.env[key] || def).trim();
}

function normalisasiKodeEvent(input) {
    if (!input) return '';
    let base = path.basename(String(input).trim());
    base = base.replace(/\.csv$/i, '');
    base = base.replace(/^pembayaran_/i, '');
    return base.trim();
}

function parseEventCode(input) {
    const raw = String(input || '').trim();
    const eventCode = normalisasiKodeEvent(raw);
    const match = eventCode.match(/^(\d{4})(\d{2})(\d{2})_([a-z0-9-]+)(?:#(\d+))?$/i);

    if (!match) {
        return {
            valid: false,
            raw,
            eventCode,
            dateCode: '',
            tanggalIndo: '',
            eventName: '',
            eventNumber: '',
            displayTag: '',
            baseTag: '',
            header: ''
        };
    }

    const [, yyyy, mm, dd, evName, evNum] = match;
    const monthIdx = Number(mm) - 1;
    const dayNum = Number(dd);
    if (monthIdx < 0 || monthIdx > 11 || dayNum < 1 || dayNum > 31) {
        return {
            valid: false,
            raw,
            eventCode,
            dateCode: '',
            tanggalIndo: '',
            eventName: '',
            eventNumber: '',
            displayTag: '',
            baseTag: '',
            header: ''
        };
    }

    const tanggalIndo = `${dayNum} ${BULAN_ID[monthIdx]} ${yyyy}`;
    const eventName = evName.toLowerCase();
    const eventNumber = evNum || '';
    const baseTag = `#${eventName}`;
    const displayTag = eventNumber ? `#${eventName} ${eventNumber}` : `#${eventName}`;
    const header = `Event '${displayTag}, tanggal ${tanggalIndo}'`;

    return {
        valid: true,
        raw,
        eventCode: `${yyyy}${mm}${dd}_${eventName}${eventNumber ? '#' + eventNumber : ''}`,
        dateCode: `${yyyy}${mm}${dd}`,
        tanggalIndo,
        eventName,
        eventNumber,
        displayTag,
        baseTag,
        header
    };
}

function resolveEventCsvFile(activeEvent, fallbackCsv = './pembayaran.csv') {
    const code = normalisasiKodeEvent(activeEvent);
    if (code) {
        const candidates = [
            path.join(DATA_DIR, `pembayaran_${code}.csv`),
            path.join(DATA_DIR, `${code}.csv`),
            path.join(__dirname, `pembayaran_${code}.csv`),
            path.join(__dirname, `${code}.csv`)
        ];
        for (const c of candidates) {
            if (fs.existsSync(c)) return c;
        }
    }
    return path.resolve(__dirname, fallbackCsv || './pembayaran.csv');
}

function getActiveEventConfig() {
    const activeEventRaw = readEnvKeyLive('ACTIVE_EVENT', '');
    const csvFileEnv = readEnvKeyLive('CSV_FILE', './pembayaran.csv');
    const parsed = parseEventCode(activeEventRaw);
    const csvPath = resolveEventCsvFile(activeEventRaw, csvFileEnv);
    const relCsvPath = './' + path.relative(__dirname, csvPath).replace(/\\/g, '/');
    return {
        ...parsed,
        activeEvent: parsed.valid ? parsed.eventCode : activeEventRaw,
        csvPath,
        relCsvPath
    };
}

function listAvailableEventFiles() {
    ensureDataDir();
    const activeCfg = getActiveEventConfig();
    const items = [];

    const dataFiles = fs.readdirSync(DATA_DIR)
        .filter(f => f.toLowerCase().endsWith('.csv') && !f.startsWith('.'))
        .sort()
        .reverse();

    for (const filename of dataFiles) {
        const fullPath = path.join(DATA_DIR, filename);
        const relPath = './data_pembayaran/' + filename;
        const parsed = parseEventCode(filename);
        const isActive = path.resolve(fullPath) === path.resolve(activeCfg.csvPath)
            || (parsed.valid && activeCfg.valid && parsed.eventCode === activeCfg.eventCode);
        items.push({
            filename,
            relPath,
            source: 'data_pembayaran',
            isActive,
            ...parsed
        });
    }

    const legacyPath = path.join(__dirname, 'pembayaran.csv');
    if (fs.existsSync(legacyPath)) {
        const parsed = parseEventCode('pembayaran.csv');
        const isActive = path.resolve(legacyPath) === path.resolve(activeCfg.csvPath);
        items.push({
            filename: 'pembayaran.csv',
            relPath: './pembayaran.csv',
            source: 'root',
            isActive,
            ...parsed
        });
    }

    return items;
}

function sanitizeCsvFilename(rawName) {
    const base = path.basename(String(rawName || '').trim()).replace(/\s+/g, '_');
    if (!base || !base.toLowerCase().endsWith('.csv')) return '';
    if (!/^[a-zA-Z0-9._#-]+$/.test(base)) return '';
    if (base.includes('..')) return '';
    return base;
}

function buildBlankRegistrationList(parsed, fallbackLabel = '', slotCount = 5) {
    const count = Math.max(4, Math.min(25, Number(slotCount) || 5));
    const header = parsed && parsed.valid
        ? `Event '${parsed.displayTag}, tanggal ${parsed.tanggalIndo}'`
        : `Event '${String(fallbackLabel || 'Event Baru').replace(/\.csv$/i, '')}'`;
    const slots = Array.from({ length: count }, (_, i) => `${i + 1}. `).join('\n');
    return `${header}\n${slots}`;
}

module.exports = {
    BULAN_ID,
    DATA_DIR,
    ensureDataDir,
    readEnvKeyLive,
    normalisasiKodeEvent,
    parseEventCode,
    resolveEventCsvFile,
    getActiveEventConfig,
    listAvailableEventFiles,
    sanitizeCsvFilename,
    buildBlankRegistrationList
};
