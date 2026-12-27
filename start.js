const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const RESTART_SIGNAL = path.join(__dirname, '.restart_bot');
let botProc = null;
let webProc = null;

// Bersihkan proses lama yang mungkin nyangkut di port 3000 atau sesi WA
function bersihkanProsesLama() {
    try {
        execSync('pkill -f "node bot-group.js" || true');
        execSync('pkill -f "node web-dashboard.js" || true');
    } catch {}
}

function jalankanBot() {
    if (botProc) {
        try { botProc.kill('SIGTERM'); } catch {}
    }
    console.log('🚀 Menjalankan bot-group.js...');
    botProc = spawn('node', ['bot-group.js'], { stdio: 'inherit', cwd: __dirname });
    botProc.on('exit', (code) => {
        if (code !== null && code !== 0) {
            console.log(`⚠️ bot-group.js berhenti (code ${code}), menyalakan ulang dalam 3 detik...`);
            setTimeout(jalankanBot, 3000);
        }
    });
}

function jalankanWeb() {
    console.log('🌐 Menjalankan web-dashboard.js...');
    webProc = spawn('node', ['web-dashboard.js'], { stdio: 'inherit', cwd: __dirname });
}

bersihkanProsesLama();
setTimeout(() => {
    jalankanBot();
    jalankanWeb();
}, 800);

// Pantau sinyal restart dari tombol Web Dashboard
setInterval(() => {
    if (fs.existsSync(RESTART_SIGNAL)) {
        fs.unlinkSync(RESTART_SIGNAL);
        console.log('🔄 Menerima sinyal restart dari Dashboard, me-restart bot-group.js...');
        jalankanBot();
    }
}, 1500);

process.on('SIGINT', () => {
    console.log('\n🛑 Menghentikan Bot & Dashboard...');
    if (botProc) botProc.kill('SIGTERM');
    if (webProc) webProc.kill('SIGTERM');
    process.exit(0);
});
