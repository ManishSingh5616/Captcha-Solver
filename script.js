// ── CONSTANTS ──────────────────────────────────────────────────────────────
const CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const VISUALLY_SIMILAR = {
    'O': '0', '0': 'O', '1': 'I', 'I': '1', '5': 'S', 'S': '5',
    '8': 'B', 'B': '8', 'Z': '2', '2': 'Z', 'G': '6', '6': 'G', 'U': 'V', 'V': 'U'
};
const TRAIT_NAMES = [
    'Contrast boost', 'Edge detect', 'Segmentation',
    'Noise filter', 'Pattern match', 'Rotation fix',
    'Color norm', 'Freq analysis', 'Adaptive thresh'
];
const DEF_NAMES = [
    'Text warp', 'Noise dots', 'Line overlay', 'Color shift',
    'Char rotate', 'Blob fill', 'Shadow', 'Grid lines'
];
const BOT_STRATEGIES = [
    'Basic OCR', 'Edge + threshold', 'Contrast boost OCR',
    'Segment + match', 'Neural pattern', 'Adaptive filter pipeline'
];

// ── STATE ──────────────────────────────────────────────────────────────────
let gen = 0, autoTimer = null, autoRunning = false;
let currentText = '';
let totalAttempts = 0, totalSuccess = 0;
let botStrength = 5, capStrength = 10;
let history = { bot: [5], cap: [100] };

// Bot genome: 9 traits [0..1] — all start weak
let botGenome = [0.08, 0.06, 0.05, 0.07, 0.06, 0.04, 0.08, 0.05, 0.06];

// CAPTCHA genome: 8 defense layers [0..1]
let capGenome = [0.08, 0.08, 0.06, 0.07, 0.05, 0.06, 0.04, 0.05];

// ── CAPTCHA DRAWING ────────────────────────────────────────────────────────
function randChar() { return CHARS[Math.floor(Math.random() * CHARS.length)]; }
function genText(n = 5) { return Array.from({ length: n }, randChar).join(''); }

function drawCaptcha(text, cg) {
    const cv = document.getElementById('cap-canvas');
    const ctx = cv.getContext('2d');
    const W = 260, H = 90;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    const warp = cg[0], noise = cg[1], lines = cg[2], colorShift = cg[3];
    const rot = cg[4], blob = cg[5], shadow = cg[6], grid = cg[7];

    // grid background
    if (grid > 0.25) {
        ctx.strokeStyle = 'rgba(140,140,180,0.22)';
        ctx.lineWidth = 0.5;
        for (let x = 0; x < W; x += 10) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
        for (let y = 0; y < H; y += 10) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    }

    // noise dots
    const nDots = Math.floor(noise * 250);
    for (let i = 0; i < nDots; i++) {
        ctx.fillStyle = `rgba(${Math.floor(Math.random() * 255)},${Math.floor(Math.random() * 255)},${Math.floor(Math.random() * 255)},0.38)`;
        ctx.beginPath();
        ctx.arc(Math.random() * W, Math.random() * H, 0.7 + Math.random() * 2, 0, Math.PI * 2);
        ctx.fill();
    }

    // overlay lines
    const nLines = Math.floor(lines * 14);
    for (let i = 0; i < nLines; i++) {
        ctx.strokeStyle = `rgba(${Math.floor(Math.random() * 200)},${Math.floor(Math.random() * 80)},${Math.floor(Math.random() * 220)},0.42)`;
        ctx.lineWidth = 0.8 + Math.random() * 1.3;
        ctx.beginPath();
        ctx.moveTo(Math.random() * W, Math.random() * H);
        ctx.lineTo(Math.random() * W, Math.random() * H);
        ctx.stroke();
    }

    // blobs
    if (blob > 0.25) {
        for (let i = 0; i < Math.ceil(blob * 6); i++) {
            ctx.fillStyle = `rgba(${60 + Math.floor(Math.random() * 140)},${60 + Math.floor(Math.random() * 100)},${120 + Math.floor(Math.random() * 110)},0.11)`;
            ctx.beginPath();
            ctx.ellipse(Math.random() * W, Math.random() * H, 10 + Math.random() * 30, 5 + Math.random() * 18, Math.random() * Math.PI, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // characters
    const charColors = ['#1a3a8a', '#8a1a2a', '#1a6a3a', '#6a3a8a', '#7a4a10'];
    text.split('').forEach((c, i) => {
        ctx.save();
        const bx = 24 + i * 44, by = 58;
        const angle = rot > 0.2 ? (Math.random() - 0.5) * rot * 1.6 : 0;
        const wx = warp > 0.18 ? (Math.random() - 0.5) * warp * 20 : 0;
        const wy = warp > 0.18 ? (Math.random() - 0.5) * warp * 14 : 0;
        ctx.translate(bx + wx, by + wy);
        ctx.rotate(angle);
        const sz = 26 + Math.floor(Math.random() * 8);
        ctx.font = `bold ${sz}px Arial, sans-serif`;
        if (shadow > 0.28) { ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillText(c, 2, 2); }
        let col = charColors[i % 5];
        if (colorShift > 0.32) {
            col = `rgb(${30 + Math.floor(Math.random() * 110)},${15 + Math.floor(Math.random() * 70)},${90 + Math.floor(Math.random() * 140)})`;
        }
        ctx.fillStyle = col;
        ctx.fillText(c, 0, 0);
        ctx.restore();
    });

    updateDefUI(cg);
}

function updateDefUI(cg) {
    const avg = cg.reduce((a, v) => a + v, 0) / cg.length;
    capStrength = Math.round(avg * 100);
    document.getElementById('def-pct').textContent = capStrength + '%';
    document.getElementById('def-bar').style.width = capStrength + '%';
    document.getElementById('m-cap').textContent = capStrength + '%';
    const active = DEF_NAMES.filter((_, i) => cg[i] > 0.28);
    document.getElementById('def-pills').innerHTML = active.length
        ? active.map(d => `<span class="pill" style="background:var(--success-bg);color:var(--success-text)">${d}</span>`).join('')
        : '<span style="font-size:11px;color:var(--text3)">Minimal defenses</span>';
    const diff = avg < 0.2 ? 'Easy' : avg < 0.4 ? 'Medium' : avg < 0.65 ? 'Hard' : 'Very Hard';
    document.getElementById('difficulty').textContent = diff;
}

// ── BOT ATTACK ENGINE ──────────────────────────────────────────────────────
// Each bot gene counters a specific CAPTCHA defense via sigmoid probability
function computeCharProb(bg, cg) {
    const counters = [
        bg[0] * 0.90 - cg[1] * 0.55 - cg[3] * 0.42,  // contrast vs noise + color
        bg[1] * 0.85 - cg[0] * 0.65 - cg[5] * 0.32,  // edge vs warp + blob
        bg[2] * 0.90 - cg[2] * 0.72 - cg[7] * 0.40,  // segment vs lines + grid
        bg[3] * 0.85 - cg[1] * 0.62,                  // noise filter vs noise
        bg[4] * 0.75 - cg[4] * 0.52 - cg[6] * 0.30,  // pattern vs rotate + shadow
        bg[5] * 0.92 - cg[4] * 0.82,                  // rotation fix vs rotate
        bg[6] * 0.82 - cg[3] * 0.72,                  // color norm vs color shift
        bg[7] * 0.72 - cg[0] * 0.52 - cg[7] * 0.32,  // freq vs warp + grid
        bg[8] * 0.82 - cg[1] * 0.42 - cg[5] * 0.42,  // adaptive thresh vs noise + blob
    ];
    const raw = counters.reduce((a, v) => a + v, 0);
    const prob = 1 / (1 + Math.exp(-raw * 3.5)); // sigmoid
    const jitter = (Math.random() - 0.5) * 0.15;
    return Math.min(0.99, Math.max(0.01, prob + jitter));
}

function runBotAttack() {
    if (!currentText) { log('Generate a CAPTCHA first.'); return; }

    // scanning animation
    const sl = document.getElementById('scan-line');
    sl.style.display = 'block';
    sl.style.top = '0px';
    let sy = 0;
    const st = setInterval(() => {
        sy += 3; sl.style.top = sy + 'px';
        if (sy > 90) { clearInterval(st); sl.style.display = 'none'; }
    }, 22);

    const activeS = TRAIT_NAMES.filter((_, i) => botGenome[i] > 0.35);
    log('Bot scanning "' + currentText + '" using ' + activeS.length + ' pipeline stages...');

    setTimeout(() => {
        const results = currentText.split('').map((actual) => {
            const prob = computeCharProb(botGenome, capGenome);
            const success = Math.random() < prob;
            let guessed = actual;
            if (!success) {
                const sim = VISUALLY_SIMILAR[actual];
                guessed = sim || CHARS[Math.floor(Math.random() * CHARS.length)];
                if (guessed === actual) guessed = CHARS[(CHARS.indexOf(actual) + 3) % CHARS.length];
            }
            return { actual, guessed, correct: success, prob };
        });

        const correct = results.filter(r => r.correct).length;
        const acc = Math.round(correct / results.length * 100);
        const fullBreak = correct === results.length;
        const partial = acc >= 60;

        // char display
        const cd = document.getElementById('char-display');
        cd.innerHTML = results.map(r => {
            const cls = r.correct ? 'c-ok' : (VISUALLY_SIMILAR[r.actual] === r.guessed ? 'c-part' : 'c-no');
            return `<div class="char-box ${cls}" title="Actual:${r.actual} | Guessed:${r.guessed} | Prob:${Math.round(r.prob * 100)}%">${r.guessed}</div>`;
        }).join('') + `<span style="font-size:11px;color:var(--text3);margin-left:8px;align-self:center">vs [${currentText}]</span>`;

        // accuracy bar
        const abar = document.getElementById('acc-bar');
        abar.style.width = acc + '%';
        abar.style.background = acc >= 80 ? '#1D9E75' : acc >= 50 ? '#BA7517' : '#E24B4A';
        document.getElementById('acc-txt').textContent = acc + '%';

        // verdict
        const vd = document.getElementById('verdict');
        if (fullBreak) {
            vd.innerHTML = '<span style="color:#1D9E75">&#x2705; CAPTCHA BROKEN — bot read every character correctly!</span>';
        } else if (partial) {
            vd.innerHTML = '<span style="color:#BA7517">&#x26A0;&#xFE0F; Partial break — ' + acc + '% accurate, CAPTCHA partially defeated</span>';
        } else {
            vd.innerHTML = '<span style="color:#E24B4A">&#x274C; Bot failed — only ' + acc + '% accuracy, needs more evolution</span>';
        }

        // stages
        document.getElementById('stage-pills').innerHTML = activeS.map(s =>
            `<span class="pill" style="background:var(--danger-bg);color:var(--danger-text)">${s}</span>`
        ).join('') || '<span style="font-size:11px;color:var(--text3)">No strong stages yet</span>';

        const stratIdx = Math.min(BOT_STRATEGIES.length - 1, Math.floor(activeS.length / 1.5));
        document.getElementById('bot-strategy').textContent = BOT_STRATEGIES[stratIdx];

        totalAttempts++;
        if (fullBreak || partial) totalSuccess++;
        document.getElementById('m-att').textContent = totalSuccess + '/' + totalAttempts;
        document.getElementById('m-rate').textContent = Math.round(totalSuccess / totalAttempts * 100) + '%';

        const icon = fullBreak ? 'BROKEN' : partial ? 'PARTIAL' : 'FAILED';
        log('[' + icon + '] Read: ' + results.map(r => r.guessed).join('') + ' | acc: ' + acc + '% | stages: ' + activeS.length);
    }, 1400);
}

// ── GA EVOLUTION ───────────────────────────────────────────────────────────
function evolveGA() {
    gen++;

    const botAvg = botGenome.reduce((a, v) => a + v, 0) / botGenome.length;
    const capAvg = capGenome.reduce((a, v) => a + v, 0) / capGenome.length;

    // Bot mutation rate is higher when weak (exploration vs exploitation)
    const mutRate = 0.30 + (1 - botAvg) * 0.50;

    // Evolve bot genome
    botGenome = botGenome.map((v, i) => {
        const defPressure = capGenome[Math.min(i, capGenome.length - 1)];
        const boost = defPressure > 0.4 ? 0.13 : 0.05;
        if (Math.random() < mutRate) {
            return Math.min(0.97, Math.max(0.03, v + (Math.random() - 0.35) * 0.42 + boost));
        }
        return Math.min(0.97, v + boost * 0.25);
    });

    // Single-point crossover: blend two parent genomes
    const crossPt = Math.floor(Math.random() * 7) + 1;
    const parent2 = botGenome.map(v => Math.min(0.97, Math.max(0.03, v + (Math.random() - 0.42) * 0.22)));
    botGenome = botGenome.map((v, i) => i < crossPt ? v : parent2[i]);

    // CAPTCHA evolves in response — adapts harder when bot is stronger
    const capMutRate = 0.15 + botAvg * 0.35;
    capGenome = capGenome.map((v, i) => {
        const botThreat = botGenome[Math.min(i, botGenome.length - 1)];
        const urgency = botThreat > 0.5 ? 0.11 : 0.02;
        if (Math.random() < capMutRate) {
            return Math.min(0.97, Math.max(0.03, v + (Math.random() - 0.30) * 0.32 + urgency));
        }
        return Math.min(0.97, v + urgency * 0.18);
    });

    botStrength = Math.round(botGenome.reduce((a, v) => a + v, 0) / botGenome.length * 100);
    capStrength = Math.round(capGenome.reduce((a, v) => a + v, 0) / capGenome.length * 100);

    history.bot.push(botStrength);
    history.cap.push(capStrength);

    document.getElementById('m-gen').textContent = gen;
    document.getElementById('gen-pill').textContent = 'Gen ' + gen;
    document.getElementById('bot-strength').textContent = botStrength + '%';
    document.getElementById('m-cap').textContent = capStrength + '%';

    if (currentText) drawCaptcha(currentText, capGenome);
    renderGenomeBars();
    drawChart();

    const who = botStrength > capStrength ? 'Bot winning' : 'CAPTCHA holding';
    log('Gen ' + gen + ': bot ' + botStrength + '% vs CAPTCHA ' + capStrength + '% | mut ' + Math.round(mutRate * 100) + '% | ' + who);
}

// ── GENOME BAR RENDER ──────────────────────────────────────────────────────
function renderGenomeBars() {
    // Bot genome
    document.getElementById('genome-bars').innerHTML = botGenome.map((v, i) => {
        const pct = Math.round(v * 100);
        const col = pct > 65 ? '#E24B4A' : pct > 40 ? '#BA7517' : '#888780';
        return `<div class="gene-row">
      <div class="gene-name">${TRAIT_NAMES[i]}</div>
      <div style="background:var(--bg2);border-radius:3px;height:7px;overflow:hidden">
        <div class="gene-bar" style="width:${pct}%;background:${col}"></div>
      </div>
      <div class="gene-pct">${pct}%</div>
    </div>`;
    }).join('');

    // CAPTCHA genome
    document.getElementById('cap-genome-bars').innerHTML = capGenome.map((v, i) => {
        const pct = Math.round(v * 100);
        const col = pct > 65 ? '#1D9E75' : pct > 40 ? '#0F6E56' : '#888780';
        return `<div class="gene-row">
      <div class="gene-name">${DEF_NAMES[i]}</div>
      <div style="background:var(--bg2);border-radius:3px;height:7px;overflow:hidden">
        <div class="gene-bar" style="width:${pct}%;background:${col}"></div>
      </div>
      <div class="gene-pct">${pct}%</div>
    </div>`;
    }).join('');

    document.getElementById('bot-strength').textContent = botStrength + '%';
}

// ── CHART ──────────────────────────────────────────────────────────────────
function drawChart() {
    const cv = document.getElementById('evo-chart');
    const W = cv.offsetWidth || 600, H = cv.offsetHeight || 120;
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    const pad = 28, n = history.bot.length;

    // grid lines + labels
    [0, 25, 50, 75, 100].forEach(v => {
        const y = H - pad - (v / 100) * (H - pad * 1.4);
        ctx.beginPath();
        ctx.strokeStyle = 'rgba(128,128,128,0.18)';
        ctx.lineWidth = 0.5;
        ctx.moveTo(pad, y); ctx.lineTo(W - 6, y); ctx.stroke();
        ctx.font = '9px sans-serif';
        ctx.fillStyle = '#888';
        ctx.textAlign = 'right';
        ctx.fillText(v + '%', pad - 3, y + 3);
    });

    // 70% threshold line
    const thY = H - pad - (70 / 100) * (H - pad * 1.4);
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(83,74,183,0.5)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 4]);
    ctx.moveTo(pad, thY); ctx.lineTo(W - 6, thY);
    ctx.stroke(); ctx.setLineDash([]);
    ctx.font = '9px sans-serif';
    ctx.fillStyle = '#534AB7';
    ctx.textAlign = 'left';
    ctx.fillText('bot wins →', pad + 4, thY - 3);

    if (n < 2) return;

    function plotLine(data, color) {
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.lineJoin = 'round';
        data.forEach((v, i) => {
            const x = pad + (i / (n - 1)) * (W - pad - 6);
            const y = H - pad - (v / 100) * (H - pad * 1.4);
            i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        });
        ctx.stroke();
        // fill under line
        ctx.beginPath();
        data.forEach((v, i) => {
            const x = pad + (i / (n - 1)) * (W - pad - 6);
            const y = H - pad - (v / 100) * (H - pad * 1.4);
            i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        });
        ctx.lineTo(W - 6, H - pad);
        ctx.lineTo(pad, H - pad);
        ctx.closePath();
        ctx.fillStyle = color + '18';
        ctx.fill();
        // dot at latest point
        const lx = pad + ((n - 1) / (n - 1)) * (W - pad - 6);
        const ly = H - pad - (data[n - 1] / 100) * (H - pad * 1.4);
        ctx.beginPath();
        ctx.arc(lx, ly, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
    }

    plotLine(history.cap, '#1D9E75');
    plotLine(history.bot, '#E24B4A');

    // gen labels on X axis
    if (n <= 16) {
        history.bot.forEach((_, i) => {
            const x = pad + (i / Math.max(n - 1, 1)) * (W - pad - 6);
            ctx.font = '8px sans-serif';
            ctx.fillStyle = '#aaa';
            ctx.textAlign = 'center';
            ctx.fillText('G' + i, x, H - 2);
        });
    }
}

// ── NEW CAPTCHA ────────────────────────────────────────────────────────────
function newCaptcha() {
    currentText = genText(5);
    document.getElementById('actual-txt').textContent = currentText;
    drawCaptcha(currentText, capGenome);
    document.getElementById('char-display').innerHTML = '<span style="font-size:13px;color:var(--text3)">Waiting for attack...</span>';
    document.getElementById('acc-bar').style.width = '0%';
    document.getElementById('acc-txt').textContent = '0%';
    document.getElementById('verdict').textContent = '—';
    document.getElementById('stage-pills').innerHTML = '';
    document.getElementById('bot-strategy').textContent = '—';
    log('New CAPTCHA generated: "' + currentText + '" | defenses: ' + (DEF_NAMES.filter((_, i) => capGenome[i] > 0.28).join(', ') || 'minimal'));
}

// ── AUTO RUN ───────────────────────────────────────────────────────────────
function toggleAuto() {
    if (autoRunning) {
        clearInterval(autoTimer);
        autoRunning = false;
        document.getElementById('auto-btn').textContent = '⟳ Auto Run';
        return;
    }
    autoRunning = true;
    document.getElementById('auto-btn').textContent = '⏸ Pause';
    autoTimer = setInterval(() => {
        if (gen >= 30) {
            clearInterval(autoTimer);
            autoRunning = false;
            document.getElementById('auto-btn').textContent = '⟳ Auto Run';
            log('30 generations complete. Arms race simulation done.');
            return;
        }
        newCaptcha();
        setTimeout(() => { runBotAttack(); setTimeout(evolveGA, 1600); }, 300);
    }, 2500);
}

// ── RESET ──────────────────────────────────────────────────────────────────
function resetAll() {
    clearInterval(autoTimer);
    autoRunning = false;
    gen = 0; currentText = '';
    totalAttempts = 0; totalSuccess = 0;
    botStrength = 5; capStrength = 10;
    botGenome = [0.08, 0.06, 0.05, 0.07, 0.06, 0.04, 0.08, 0.05, 0.06];
    capGenome = [0.08, 0.08, 0.06, 0.07, 0.05, 0.06, 0.04, 0.05];
    history = { bot: [5], cap: [100] };
    document.getElementById('auto-btn').textContent = '⟳ Auto Run';
    document.getElementById('m-gen').textContent = '0';
    document.getElementById('m-rate').textContent = '0%';
    document.getElementById('m-cap').textContent = '100%';
    document.getElementById('m-att').textContent = '0/0';
    document.getElementById('gen-pill').textContent = 'Gen 0';
    document.getElementById('actual-txt').textContent = '—';
    document.getElementById('char-display').innerHTML = '<span style="font-size:13px;color:var(--text3)">Waiting for attack...</span>';
    document.getElementById('acc-bar').style.width = '0%';
    document.getElementById('acc-txt').textContent = '0%';
    document.getElementById('verdict').textContent = '—';
    document.getElementById('stage-pills').innerHTML = '';
    document.getElementById('def-pills').innerHTML = '';
    document.getElementById('def-pct').textContent = '10%';
    document.getElementById('def-bar').style.width = '10%';
    document.getElementById('difficulty').textContent = '—';
    document.getElementById('bot-strength').textContent = '5%';
    document.getElementById('bot-strategy').textContent = '—';
    document.getElementById('genome-bars').innerHTML = '';
    document.getElementById('cap-genome-bars').innerHTML = '';
    document.getElementById('log-box').innerHTML = 'Reset complete. Click "New CAPTCHA" → "Bot Attack" → "Evolve GA".<br>';
    document.getElementById('cap-canvas').getContext('2d').clearRect(0, 0, 260, 90);
    drawChart();
}

// ── LOG ────────────────────────────────────────────────────────────────────
function log(msg) {
    const b = document.getElementById('log-box');
    b.innerHTML += msg + '<br>';
    b.scrollTop = b.scrollHeight;
}

// ── INIT ───────────────────────────────────────────────────────────────────
renderGenomeBars();
drawChart();