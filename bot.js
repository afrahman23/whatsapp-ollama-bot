const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const pino = require('pino');
const qrcode = require('qrcode-terminal');

const OLLAMA_URL = 'http://localhost:11434/api/chat';
const ALLOWED_NUMBERS = [];

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info');

    const sock = makeWASocket({
        auth: state,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            console.log('\nScan QR code ini di WhatsApp (Settings -> Linked Devices):');
            qrcode.generate(qr, { small: true });
        }

        if (connection === 'close') {
            const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
            console.log('Koneksi terputus. Reconnect:', shouldReconnect);
            if (shouldReconnect) startBot();
        } else if (connection === 'open') {
            console.log('✅ WhatsApp terhubung ke Ollama (qwen3:8b)!');
        }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;

        for (const msg of messages) {
            if (!msg.message || msg.key.fromMe) continue;

            const sender = msg.key.remoteJid;
            if (sender.endsWith('@g.us') || sender === 'status@broadcast') continue;
            if (ALLOWED_NUMBERS.length > 0 && !ALLOWED_NUMBERS.includes(sender)) continue;

            const text = msg.message.conversation || msg.message.extendedTextMessage?.text;
            if (!text) continue;

            console.log(`Pesan dari ${sender}: ${text}`);

            try {
                const response = await fetch(OLLAMA_URL, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        model: 'qwen3:8b',
                        stream: false,
                        think: false,
                        messages: [
                            { role: 'system', content: 'Kamu adalah asisten WhatsApp yang ringkas dan membantu.' },
                            { role: 'user', content: text }
                        ]
                    })
                });

                const data = await response.json();
                const replyText = data?.message?.content?.trim();

                if (replyText) {
                    await sock.sendMessage(sender, { text: replyText }, { quoted: msg });
                }
            } catch (err) {
                console.error('Ollama Error:', err.message);
                await sock.sendMessage(sender, { text: 'Maaf, Ollama lokal sedang tidak merespons.' });
            }
        }
    });
}

startBot();
