import * as apiService from '../../services/apiService.js';
import * as learningPathService from '../../services/learningPathService.js';
import { showToast } from '../../services/toastService.js';

let cards = [];
let cardIndex = 0;
let flipped = false;
let titleTaps = 0;

function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export async function init() {
    document.getElementById('tutor-generate').onclick = generateRoadmap;
    document.querySelectorAll('.tutor-chip').forEach(chip => {
        chip.onclick = () => {
            document.getElementById('tutor-goal').value = chip.textContent.trim();
            generateRoadmap();
        };
    });
    document.getElementById('tutor-ask').onclick = askTutor;
    document.getElementById('tutor-question').addEventListener('keydown', e => { if (e.key === 'Enter') askTutor(); });

    // Hidden Expo Mode: tap the title 5 times (minister demo dashboard).
    document.getElementById('tutor-title').onclick = () => {
        if (++titleTaps >= 5) { titleTaps = 0; toggleExpoMode(); }
    };

    document.getElementById('wat-start').onclick = startWat;
    document.getElementById('ielts-grade-btn').onclick = gradeEssay;
    await loadFlashcards();
    document.getElementById('flash-flip').onclick = () => { flipped = !flipped; renderCard(); };
    document.getElementById('flashcard').onclick = () => { flipped = !flipped; renderCard(); };
    document.getElementById('flash-next').onclick = () => { cardIndex = (cardIndex + 1) % cards.length; flipped = false; renderCard(); };
    document.getElementById('flash-speak').onclick = () => {
        const c = cards[cardIndex];
        if (c && 'speechSynthesis' in window) {
            speechSynthesis.cancel();
            speechSynthesis.speak(new SpeechSynthesisUtterance(flipped ? `${c.options[c.correctAnswerIndex]}. ${c.explanation}` : c.question));
        }
    };
}

async function generateRoadmap() {
    const goal = document.getElementById('tutor-goal').value.trim();
    if (!goal) { showToast('Type your goal first — anything you want to learn.', 'error'); return; }
    const box = document.getElementById('tutor-roadmap');
    box.innerHTML = '<div class="card" style="padding:1.25rem;">Your tutor is building your personal roadmap…</div>';
    const data = await fetch('/api/roadmap', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            goal,
            level: document.getElementById('tutor-level').value,
            minutesPerDay: Number(document.getElementById('tutor-minutes').value),
            targetDays: Number(document.getElementById('tutor-days').value),
        }),
    }).then(r => r.ok ? r.json() : null).catch(() => null);
    if (!data) { box.innerHTML = '<div class="card" style="padding:1.25rem;">Roadmap engine unavailable.</div>'; return; }

    box.innerHTML = `
        <div class="card" style="padding:1.25rem;">
            <h2 style="margin-top:0;">🗺️ Your ${esc(data.goal)} Roadmap</h2>
            <p>${esc(data.tutorNote)}</p>
            <p><strong>${data.targetDays} days · ${data.minutesPerDay} min/day · ~${data.totalHours} total hours · ${data.roadmap.length} phases</strong></p>
            ${data.roadmap.map(p => `
                <div class="roadmap-phase">
                    <strong>Phase ${p.phase} (${esc(p.days)}): ${esc(p.title)}</strong>
                    <p style="margin:0.4rem 0;">${esc(p.detail)}</p>
                    <p style="margin:0.2rem 0;opacity:0.85;">Daily: ${esc(p.dailyRoutine)}</p>
                    <p style="margin:0.2rem 0;">🎯 ${esc(p.milestone)}</p>
                </div>`).join('')}
            <h3>Your First 7 Days</h3>
            ${data.firstWeek.map(d => `<p style="margin:0.3rem 0;"><strong>Day ${d.day}:</strong> ${esc(d.task)}</p>`).join('')}
            <div style="display:flex;gap:0.6rem;flex-wrap:wrap;margin-top:1rem;">
                <button class="btn btn-primary" id="roadmap-start">Start This Journey in Knowledge Tester</button>
                <button class="btn" id="roadmap-print">Print / Save Roadmap</button>
            </div>
            <p style="opacity:0.7;font-size:0.85rem;margin-top:0.8rem;">${esc(data.generatedBy)}</p>
        </div>`;
    document.getElementById('roadmap-start').onclick = async () => {
        await learningPathService.startOrGetJourney(data.goal, {
            totalLevels: 50,
            description: `${data.targetDays}-day personal roadmap · ${data.minutesPerDay} min/day`,
            styleClass: 'topic-programming',
        });
        showToast(`Journey started: ${data.goal}. Find it in Journeys.`, 'success');
    };
    document.getElementById('roadmap-print').onclick = () => window.print();
    box.scrollIntoView({ behavior: 'smooth' });
}

async function askTutor() {
    const input = document.getElementById('tutor-question');
    const question = input.value.trim();
    if (!question) return;
    input.value = '';
    const chat = document.getElementById('tutor-chat');
    chat.innerHTML += `<div style="text-align:right;"><span style="display:inline-block;padding:0.6rem 0.9rem;border-radius:14px;background:var(--color-primary,#7c3aed);color:#fff;">${esc(question)}</span></div>`;
    const data = await fetch('/api/tutor-ask', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
    }).then(r => r.ok ? r.json() : null).catch(() => null);
    chat.innerHTML += `<div><span style="display:inline-block;padding:0.6rem 0.9rem;border-radius:14px;background:var(--color-surface-hover,rgba(0,0,0,0.06));">${esc(data?.answer || 'Tutor unavailable right now.')}</span></div>`;
}

async function loadFlashcards() {
    const data = await fetch('/api/daily-challenge').then(r => r.ok ? r.json() : null).catch(() => null);
    cards = data?.questions || [];
    cardIndex = 0; flipped = false;
    renderCard();
}

function renderCard() {
    const el = document.getElementById('flashcard');
    const c = cards[cardIndex];
    if (!c) { el.textContent = 'No cards today.'; return; }
    el.innerHTML = flipped
        ? `<strong>Answer: ${esc(c.options[c.correctAnswerIndex])}</strong><p>${esc(c.explanation)}</p><p style="opacity:0.75;">${esc(c.category)} · Card ${cardIndex + 1}/${cards.length}</p>`
        : `<strong>${esc(c.question)}</strong><p style="opacity:0.75;">Tap to flip · ${esc(c.category)} · Card ${cardIndex + 1}/${cards.length}</p>`;
}

async function toggleExpoMode() {
    const box = document.getElementById('expo-mode');
    if (box.style.display === 'block') { box.style.display = 'none'; return; }
    const status = await apiService.checkSystemStatus();
    const exams = await apiService.fetchExams();
    box.style.display = 'block';
    box.innerHTML = `
        <div class="card" style="padding:1.5rem;border:2px solid var(--color-primary,#7c3aed);">
            <h2 style="margin-top:0;">🏛️ Expo Mode — Minister Dashboard</h2>
            <p>Knowledge Tester aligns with KP <strong>Parho KP</strong> reforms: digitised learning on phones, offline-first, Urdu/English/Pashto, AI personalisation.</p>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:1rem;text-align:center;">
                <div><div class="expo-stat">${status.offlineBankQuestions || 205}</div>offline questions</div>
                <div><div class="expo-stat">${exams.length || 8}</div>national exam mocks</div>
                <div><div class="expo-stat">Rs 0</div>cost per student offline</div>
                <div><div class="expo-stat">100%</div>works in airplane mode</div>
            </div>
            <h3>60-Second Minister Demo</h3>
            <p>1. Turn on <strong>airplane mode</strong> — live, in front of them.</p>
            <p>2. Personal Tutor → type <strong>"German language"</strong> → instant roadmap appears. No internet.</p>
            <p>3. Mock Exams → <strong>ISSB or MDCAT</strong> → timed test with real pattern.</p>
            <p>4. Finish → subject breakdown + <strong>certificate download</strong>.</p>
            <p>5. Say: <em>"Made in Shabqadar, Charsadda — for every student of Khyber Pakhtunkhwa."</em></p>
            <p style="opacity:0.75;">Tap the page title 5 times to hide this panel.</p>
        </div>`;
    box.scrollIntoView({ behavior: 'smooth' });
}

export function destroy() {
    if ('speechSynthesis' in window) speechSynthesis.cancel();
}


let watWords = [], watIndex = 0, watTimer = null, watAnswers = [];
async function startWat() {
    const data = await fetch('/api/wat').then(r => r.ok ? r.json() : null).catch(() => null);
    watWords = data?.words || ['Courage','Mother','Failure','Leader','Pakistan','Hope','Duty','Victory','Truth','Dream'];
    watIndex = 0; watAnswers = [];
    showWatWord();
}
function showWatWord() {
    const area = document.getElementById('wat-area');
    if (watIndex >= watWords.length) {
        clearInterval(watTimer);
        area.innerHTML = `<p><strong>WAT complete: ${watAnswers.filter(a => a.trim()).length}/${watWords.length} sentences.</strong></p>` +
            watWords.map((w, i) => `<p style="margin:0.25rem 0;"><strong>${esc(w)}:</strong> ${esc(watAnswers[i] || '— blank —')}</p>`).join('') +
            '<p>Officer tip: positive, action-based sentences. Never write negative or passive lines.</p>';
        return;
    }
    let seconds = 15;
    area.innerHTML = `
        <p style="opacity:0.75;">Word ${watIndex + 1}/${watWords.length} · <span id="wat-clock">15</span>s</p>
        <h2 style="font-size:2.2rem;margin:0.4rem 0;">${esc(watWords[watIndex])}</h2>
        <input id="wat-input" type="text" placeholder="Write your sentence fast…" style="width:100%;padding:0.8rem;border-radius:10px;">
        <button id="wat-next" class="btn btn-primary" style="margin-top:0.6rem;">Next Word</button>`;
    const input = document.getElementById('wat-input');
    input.focus();
    const advance = () => { clearInterval(watTimer); watAnswers[watIndex] = input.value; watIndex++; showWatWord(); };
    document.getElementById('wat-next').onclick = advance;
    input.addEventListener('keydown', e => { if (e.key === 'Enter') advance(); });
    clearInterval(watTimer);
    watTimer = setInterval(() => {
        seconds--;
        const clock = document.getElementById('wat-clock');
        if (clock) clock.textContent = seconds;
        if (seconds <= 0) advance();
    }, 1000);
}

async function gradeEssay() {
    const essay = document.getElementById('ielts-essay').value.trim();
    const box = document.getElementById('ielts-result');
    if (essay.split(/\s+/).length < 40) { box.textContent = 'Write at least 40 words first.'; return; }
    box.textContent = 'Grading…';
    const data = await fetch('/api/ielts-grade', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ essay }),
    }).then(r => r.ok ? r.json() : null).catch(() => null);
    if (!data) { box.textContent = 'Grader unavailable offline for long essays — try again with internet.'; return; }
    box.innerHTML = `
        <h3>Overall Band: ${data.overallBand}</h3>
        <p>Task Response ${data.taskResponse} · Coherence ${data.coherence} · Vocabulary ${data.vocabulary} · Grammar ${data.grammar}</p>
        <p><strong>Strengths:</strong></p>${(data.strengths || []).map(s => `<p style="margin:0.2rem 0;">✅ ${esc(s)}</p>`).join('')}
        <p><strong>Fix these:</strong></p>${(data.fixes || []).map(s => `<p style="margin:0.2rem 0;">🔧 ${esc(s)}</p>`).join('')}
        <p style="opacity:0.7;font-size:0.85rem;">${data.source === 'ai' ? 'Graded by AI' : 'Offline estimate — connect for full AI grading'}</p>`;
}
