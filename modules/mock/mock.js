import * as apiService from '../../services/apiService.js';
import * as historyService from '../../services/historyService.js';
import * as firebaseService from '../../services/firebaseService.js';
import { showToast } from '../../services/toastService.js';

let exam = null;
let answers = [];
let current = 0;
let timerId = null;
let secondsLeft = 0;

function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export async function init() {
    const list = document.getElementById('mock-exam-list');
    const exams = await apiService.fetchExams();
    if (!exams.length) {
        list.innerHTML = '<p>Mock exams unavailable — check your connection to the Knowledge Tester server.</p>';
        return;
    }
    list.innerHTML = '';
    exams.forEach(e => {
        const btn = document.createElement('button');
        btn.className = 'card mock-exam-card';
        btn.style.padding = '1.1rem';
        btn.innerHTML = `<h3 style="margin:0 0 0.4rem;">${esc(e.name)}</h3>
            <p style="margin:0 0 0.6rem;opacity:0.85;">${esc(e.realPattern)}</p>
            <strong>Mini-mock: ${e.questions} questions · ${e.minutes} min${e.negative ? ` · −${e.negative} negative` : ' · no negative'} · Pass ${e.passPercent}%</strong>`;
        btn.onclick = () => startExam(e.id);
        list.appendChild(btn);
    });
}

async function startExam(examId) {
    const data = await apiService.startMockExam(examId);
    if (!data || !data.questions?.length) { showToast('Could not start mock exam.', 'error'); return; }
    exam = data;
    answers = new Array(exam.questions.length).fill(-1);
    current = 0;
    secondsLeft = exam.minutes * 60;
    document.getElementById('mock-exam-list').style.display = 'none';
    document.getElementById('mock-result').style.display = 'none';
    document.getElementById('mock-runner').style.display = 'block';
    document.getElementById('mock-title').textContent = exam.name;
    document.getElementById('mock-prev').onclick = () => { if (current > 0) { current--; render(); } };
    document.getElementById('mock-next').onclick = () => { if (current < exam.questions.length - 1) { current++; render(); } };
    document.getElementById('mock-submit').onclick = () => finish(false);
    document.getElementById('mock-speak').onclick = speakQuestion;
    clearInterval(timerId);
    timerId = setInterval(tick, 1000);
    tick();
    render();
}

function tick() {
    const el = document.getElementById('mock-timer');
    const m = Math.floor(secondsLeft / 60), s = secondsLeft % 60;
    el.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    el.style.color = secondsLeft <= 60 ? 'var(--color-error, red)' : '';
    if (secondsLeft <= 0) { finish(true); return; }
    secondsLeft--;
}

function speakQuestion() {
    const q = exam.questions[current];
    if (!('speechSynthesis' in window)) { showToast('Voice not supported in this browser.', 'error'); return; }
    speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(`${q.question}. Options: ${q.options.map((o, i) => `${'ABCD'[i]}. ${o}`).join('. ')}`);
    utter.rate = 0.95;
    speechSynthesis.speak(utter);
}

function render() {
    const q = exam.questions[current];
    document.getElementById('mock-progress').textContent =
        `Question ${current + 1} of ${exam.questions.length} · Answered ${answers.filter(a => a >= 0).length}`;
    document.getElementById('mock-question').textContent = q.question;
    const box = document.getElementById('mock-options');
    box.innerHTML = '';
    q.options.forEach((opt, i) => {
        const btn = document.createElement('button');
        btn.className = 'mock-opt' + (answers[current] === i ? ' selected' : '');
        btn.textContent = `${'ABCD'[i]}. ${opt}`;
        btn.onclick = () => { answers[current] = i; render(); };
        box.appendChild(btn);
    });
}

function bandFromPercent(p) {
    if (p >= 90) return '8.0+';
    if (p >= 80) return '7.5';
    if (p >= 72) return '7.0';
    if (p >= 62) return '6.5';
    if (p >= 52) return '6.0';
    if (p >= 42) return '5.5';
    return '5.0 or below';
}

function finish(timeUp) {
    clearInterval(timerId);
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    let correct = 0, wrong = 0;
    const byCat = {};
    exam.questions.forEach((q, i) => {
        byCat[q.category] = byCat[q.category] || { correct: 0, total: 0 };
        byCat[q.category].total++;
        if (answers[i] === q.correctAnswerIndex) { correct++; byCat[q.category].correct++; }
        else if (answers[i] >= 0) wrong++;
    });
    const total = exam.questions.length;
    const rawScore = correct - wrong * (exam.negative || 0);
    const percent = Math.max(0, Math.round((rawScore / total) * 100));
    const passed = percent >= exam.passPercent;
    const weak = Object.entries(byCat)
        .map(([cat, v]) => ({ cat, pct: Math.round((v.correct / v.total) * 100), ...v }))
        .sort((a, b) => a.pct - b.pct);

    const result = {
        exam: exam.exam, name: exam.name, correct, wrong, total, percent, passed,
        weak: weak.slice(0, 3), date: new Date().toISOString(),
    };
    try {
        const prev = JSON.parse(localStorage.getItem('skill-apex-mock-results') || '[]');
        prev.unshift(result);
        localStorage.setItem('skill-apex-mock-results', JSON.stringify(prev.slice(0, 20)));
    } catch (e) {}
    historyService.addQuizAttempt({ topic: exam.name, score: correct, totalQuestions: total, xpGained: correct * 10 + (passed ? 100 : 0) });

    document.getElementById('mock-runner').style.display = 'none';
    const box = document.getElementById('mock-result');
    box.style.display = 'block';
    box.innerHTML = `
        <div class="card" style="padding:1.5rem;text-align:center;">
            <h2>${timeUp ? 'Time Up! ' : ''}${passed ? '🎉 Passed' : 'Keep Pushing'} — ${esc(exam.name)}</h2>
            <p style="font-size:2.2rem;font-weight:800;margin:0.5rem 0;">${percent}%</p>
            <p>${correct} correct · ${wrong} wrong · ${total - correct - wrong} skipped · Pass mark ${exam.passPercent}%${exam.negative ? ` · negative −${exam.negative} applied` : ''}</p>
            ${exam.bandPredictor ? `<p><strong>Estimated IELTS band (reading/grammar): ${bandFromPercent(percent)}</strong></p>` : ''}
            <h3 style="text-align:left;">Subject breakdown — weakest first</h3>
            ${weak.map(w => `<p style="text-align:left;margin:0.3rem 0;">${esc(w.cat)}: ${w.correct}/${w.total} (${w.pct}%) ${w.pct < 50 ? '⚠️ drill this' : ''}</p>`).join('')}
            <div style="display:flex;gap:0.6rem;justify-content:center;flex-wrap:wrap;margin-top:1rem;">
                <button class="btn btn-primary" id="mock-cert">Download Certificate</button>
                <button class="btn" id="mock-again">Another Mock</button>
            </div>
        </div>`;
    document.getElementById('mock-again').onclick = () => {
        box.style.display = 'none';
        document.getElementById('mock-exam-list').style.display = 'grid';
    };
    document.getElementById('mock-cert').onclick = () => downloadCertificate(result);
}

function downloadCertificate(result) {
    const name = firebaseService.getUserName();
    const displayName = (!name || name === 'Agent') ? 'Knowledge Tester Student' : name;
    const canvas = document.createElement('canvas');
    canvas.width = 1200; canvas.height = 850;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, 1200, 850);
    ctx.strokeStyle = '#7c3aed'; ctx.lineWidth = 10; ctx.strokeRect(40, 40, 1120, 770);
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
    ctx.font = 'bold 54px sans-serif'; ctx.fillText('KNOWLEDGE TESTER', 600, 150);
    ctx.font = '30px sans-serif'; ctx.fillStyle = '#c4b5fd';
    ctx.fillText('Certificate of Achievement', 600, 210);
    ctx.fillStyle = '#ffffff'; ctx.font = '26px sans-serif';
    ctx.fillText('This certifies that', 600, 300);
    ctx.font = 'bold 48px sans-serif'; ctx.fillText(displayName, 600, 370);
    ctx.font = '26px sans-serif';
    ctx.fillText(`scored ${result.percent}% in the ${result.name} mock exam`, 600, 450);
    ctx.fillText(`(${result.correct}/${result.total} correct · ${result.passed ? 'PASSED' : 'completed'})`, 600, 500);
    ctx.font = '22px sans-serif'; ctx.fillStyle = '#94a3b8';
    ctx.fillText(new Date(result.date).toDateString(), 600, 600);
    ctx.fillText('Made in Shabqadar, Khyber Pakhtunkhwa · skill-apex.onrender.com', 600, 740);
    const a = document.createElement('a');
    a.download = `knowledge-tester-certificate-${result.exam}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
    showToast('Certificate downloaded.', 'success');
}

export function destroy() {
    clearInterval(timerId);
    if ('speechSynthesis' in window) speechSynthesis.cancel();
}
