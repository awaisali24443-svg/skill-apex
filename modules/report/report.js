
import * as historyService from '../../services/historyService.js';
import * as libraryService from '../../services/libraryService.js';
import * as vfxService from '../../services/vfxService.js';
import * as eloService from '../../services/eloService.js';

let elements = {};

function renderDecayGraph() {
    const container = document.getElementById('decay-lines');
    if (!container) return;

    const width = container.clientWidth;
    const height = 200;
    
    // Simulate a decay curve based on actual library status
    const library = libraryService.getLibrary();
    let avgInterval = 1;
    if (library.length > 0) {
        avgInterval = library.reduce((acc, q) => acc + (q.srs.interval || 1), 0) / library.length;
    }

    const points = [];
    for (let i = 0; i <= 10; i++) {
        const x = (i / 10) * width;
        // Exponential decay simulation: y = 100 * e^(-day/stability)
        const y = height - (height * Math.exp(-i / (avgInterval * 2)));
        points.push(`${x},${y}`);
    }

    container.innerHTML = `
        <svg width="100%" height="100%" style="overflow: visible;">
            <defs>
                <linearGradient id="decayGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="var(--color-primary)" stop-opacity="0.3"/>
                    <stop offset="100%" stop-color="var(--color-primary)" stop-opacity="0"/>
                </linearGradient>
            </defs>
            <path d="M 0,${height} L ${points.join(' L ')} L ${width},${height} Z" fill="url(#decayGrad)" />
            <path d="M 0,${height} L ${points.join(' L ')}" fill="none" stroke="var(--color-primary)" stroke-width="3" />
            ${points.map((p, i) => `<circle cx="${p.split(',')[0]}" cy="${p.split(',')[1]}" r="4" fill="var(--color-background)" stroke="var(--color-primary)" stroke-width="2" />`).join('')}
        </svg>
    `;
}

export function init() {
    elements = {
        gradeLetter: document.getElementById('grade-letter'),
        totalTime: document.getElementById('total-time'),
        knowledgeIndex: document.getElementById('knowledge-index'),
        topicBars: document.getElementById('topic-bars')
    };

    const history = historyService.getHistory();
    if (history.length > 0) {
        elements.knowledgeIndex.textContent = new Set(history.map(h => h.topic.split('-')[0])).size;
        elements.totalTime.textContent = `${Math.round(history.length * 0.5)}h`;
        const quizzes = history.filter(h => h.type === 'quiz' && h.totalQuestions > 0);
        if (quizzes.length > 0) {
            const accuracy = quizzes.reduce((a, h) => a + h.score, 0) / quizzes.reduce((a, h) => a + h.totalQuestions, 0);
            elements.gradeLetter.textContent =
                accuracy >= 0.9 ? 'A+' : accuracy >= 0.8 ? 'A' : accuracy >= 0.7 ? 'B' :
                accuracy >= 0.6 ? 'C' : accuracy >= 0.5 ? 'D' : 'E';
        } else {
            elements.gradeLetter.textContent = '—';
        }
    }

    const forecastEl = document.getElementById('decay-forecast-text');
    if (forecastEl) {
        const library = libraryService.getLibrary();
        if (library.length > 0) {
            const avg = library.reduce((acc, q) => acc + (q.srs?.interval || 1), 0) / library.length;
            const days = Math.max(1, Math.round(avg * 0.7));
            forecastEl.textContent = `Based on your ${library.length} saved questions (average review interval ${avg.toFixed(1)} days), recall starts dropping after about ${days} day${days === 1 ? '' : 's'} without review.`;
        }
    }

    const eloEl = document.getElementById('elo-ladder');
    if (eloEl) {
        const ratings = Object.entries(eloService.getRatings()).sort((a, b) => b[1].rating - a[1].rating);
        eloEl.innerHTML = ratings.length
            ? ratings.map(([topic, r]) => `<p style="margin:0.35rem 0;"><strong>${String(topic).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}</strong> — ${r.rating} (${eloService.ratingLabel(r.rating)}) · ${r.correct}/${r.answered} correct</p>`).join('')
            : '<p>Play a quiz level and your Elo rating per topic appears here.</p>';
    }

    const mockEl = document.getElementById('mock-weak');
    if (mockEl) {
        let mocks = [];
        try { mocks = JSON.parse(localStorage.getItem('skill-apex-mock-results') || '[]'); } catch (e) {}
        mockEl.innerHTML = mocks.length
            ? `<p><strong>${mocks[0].name}</strong> — ${mocks[0].percent}% (${mocks[0].passed ? 'passed' : 'not yet'})</p>` +
              mocks[0].weak.map(w => `<p style="margin:0.35rem 0;">${w.cat}: ${w.pct}% ${w.pct < 50 ? '⚠️ drill this first' : ''}</p>`).join('')
            : '<p>No mock exam yet. Open Mock Exams and test yourself under real exam timing.</p>';
    }

    renderDecayGraph();
    window.addEventListener('resize', renderDecayGraph);
}

export function destroy() {
    window.removeEventListener('resize', renderDecayGraph);
}
