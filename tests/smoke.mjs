// Smoke tests: boot the real server on a test port (no API key) and verify
// the offline engine, validation, and static-file allowlist end to end.
import { spawn } from 'child_process';

const PORT = 3219;
const BASE = `http://localhost:${PORT}`;
let passed = 0, failed = 0;
function check(name, cond, extra = '') {
    if (cond) { passed++; console.log(`  PASS ${name}`); }
    else { failed++; console.log(`  FAIL ${name} ${extra}`); }
}
async function post(path, body) {
    const res = await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    let data = null; try { data = await res.json(); } catch {}
    return { status: res.status, data };
}

const server = spawn('node', ['server.js'], {
    env: { ...process.env, PORT: String(PORT), API_KEY: '', GEMINI_API_KEY: '', HF_API_KEY: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
});
try {
    // wait for health
    let health = null;
    for (let i = 0; i < 40 && !health; i++) {
        try { const r = await fetch(BASE + '/api/health'); if (r.ok) health = await r.json(); } catch {}
        if (!health) await new Promise(r => setTimeout(r, 250));
    }
    check('health online', health?.status === 'online');
    check('offline bank loaded (>=250 questions)', (health?.offlineBankQuestions || 0) >= 250, `got ${health?.offlineBankQuestions}`);
    check('AI honestly reported unconfigured', health?.aiConfigured === false);

    for (const [topic, cat] of [['Biology — MDCAT','biology'],['Physics — ETEA','physics'],['Computer Science','computer-science'],['Pakistan & KP General Knowledge','pakistan-kp-gk'],['English Grammar & Vocabulary','english']]) {
        const { status, data } = await post('/api/generate-level-questions', { topic, level: 3 });
        check(`offline questions: ${topic}`, status === 200 && data?.source === 'offline-bank' && data?.category === cat && data.questions.length === 5 &&
            data.questions.every(q => q.options.length === 4 && q.correctAnswerIndex >= 0 && q.correctAnswerIndex < 4 && q.explanation));
    }
    const a = await post('/api/generate-level-questions', { topic: 'Mathematics', level: 1 });
    const b = await post('/api/generate-level-questions', { topic: 'Mathematics', level: 1 });
    check('same level = same questions (deterministic)', JSON.stringify(a.data.questions) === JSON.stringify(b.data.questions));

    check('missing topic -> 400', (await post('/api/generate-level-questions', { level: 1 })).status === 400);
    check('bad level -> 400', (await post('/api/generate-level-questions', { topic: 'Physics', level: 999 })).status === 400);
    check('oversized topic -> 400', (await post('/api/generate-journey-plan', { topic: 'x'.repeat(500) })).status === 400);

    const plan = await post('/api/generate-journey-plan', { topic: 'Chemistry' });
    check('offline journey plan', plan.status === 200 && plan.data.totalLevels >= 10 && !!plan.data.description);
    const outline = await post('/api/generate-curriculum-outline', { topic: 'Chemistry', totalLevels: 25 });
    check('offline curriculum outline', outline.status === 200 && outline.data.chapters.length === 5);
    const explain = await post('/api/explain-error', { topic: 'Physics', question: 'Unit of force?', userSelection: 'Joule', correctOption: 'Newton' });
    check('offline explain-error', explain.status === 200 && explain.data.explanation.includes('Newton'));

    let step = await post('/api/interview-step', { history: [] });
    check('interview asks topic', step.data?.status === 'continue');
    step = await post('/api/interview-step', { history: [{ role: 'user', text: 'Biology' }] });
    check('interview asks experience', step.data?.status === 'continue');
    step = await post('/api/interview-step', { history: [{ role: 'user', text: 'Biology' }, { role: 'user', text: 'more than a year' }] });
    check('interview asks confidence', step.data?.status === 'continue');
    step = await post('/api/interview-step', { history: [{ role: 'user', text: 'Biology' }, { role: 'user', text: 'more than a year' }, { role: 'user', text: '8' }] });
    check('interview completes with level', step.data?.status === 'complete' && step.data.recommendedLevel >= 1 && step.data.recommendedLevel <= 100);
    check('bad history -> 400', (await post('/api/interview-step', { history: 'nope' })).status === 400);

    for (const p of ['/', '/topics', '/leaderboard', '/game', '/level', '/interview', '/profile', '/settings']) {
        const r = await fetch(BASE + p);
        check(`page ${p} 200`, r.status === 200, `got ${r.status}`);
    }
    for (const p of ['/server.js', '/package.json', '/.env', '/node_modules/express/package.json', '/tests/smoke.mjs']) {
        const r = await fetch(BASE + p);
        check(`blocked ${p}`, r.status === 404, `got ${r.status}`);
    }

    const examsRes = await fetch(BASE + '/api/exams');
    const examsData = await examsRes.json();
    check('exams list has 8 Pakistan tests', examsData.exams?.length === 8, `got ${examsData.exams?.length}`);
    for (const examId of ['mdcat','etea','ielts','issb','css','kppsc','gat','lat']) {
        const { status, data } = await post('/api/mock-exam', { exam: examId });
        check(`mock exam: ${examId}`, status === 200 && data.questions.length >= 15 && data.minutes > 0 &&
            data.questions.every(q => q.options.length === 4 && q.category));
    }
    check('unknown exam -> 400', (await post('/api/mock-exam', { exam: 'nope' })).status === 400);
    for (const [topic, cat] of [['IELTS English','ielts'],['ISSB Intelligence','issb-intelligence'],['CSS / PMS General Knowledge','css-gk'],['Urdu','urdu']]) {
        const { status, data } = await post('/api/generate-level-questions', { topic, level: 2 });
        check(`offline questions: ${topic}`, status === 200 && data.category === cat && data.questions.length === 5);
    }
    const mockPage = await fetch(BASE + '/mock');
    check('page /mock 200', mockPage.status === 200);
    check('voice-token without key -> 503 honest', (await post('/api/voice-token', {})).status === 503);
    const roadmap = await post('/api/roadmap', { goal: 'Spanish language', level: 'beginner', minutesPerDay: 45, targetDays: 90 });
    check('roadmap: Spanish personal tutor', roadmap.status === 200 && roadmap.data.type === 'language' && roadmap.data.roadmap.length >= 5 && roadmap.data.firstWeek.length === 7);
    const roadmap2 = await post('/api/roadmap', { goal: 'German', level: 'intermediate', minutesPerDay: 30, targetDays: 60 });
    check('roadmap: German any-course', roadmap2.status === 200 && roadmap2.data.roadmap.length >= 4);
    check('roadmap missing goal -> 400', (await post('/api/roadmap', {})).status === 400);
    const ask = await post('/api/tutor-ask', { question: 'What is photosynthesis in plants?' });
    check('tutor-ask offline answer', ask.status === 200 && ask.data.answer.length > 20);
    const daily = await fetch(BASE + '/api/daily-challenge').then(r => r.json());
    check('daily challenge 5 questions', daily.questions?.length === 5);
    const tutorPage = await fetch(BASE + '/tutor');
    check('page /tutor 200', tutorPage.status === 200);
    for (const [topic, cat] of [['Spanish Language','spanish'],['German Language','german'],['Pashto Language','pashto']]) {
        const { status, data } = await post('/api/generate-level-questions', { topic, level: 1 });
        check(`offline questions: ${topic}`, status === 200 && data.category === cat && data.questions.length === 5);
    }
    const wat = await fetch(BASE + '/api/wat').then(r => r.json());
    check('WAT trainer 20 words 15s', wat.words?.length === 20 && wat.secondsPerWord === 15);
    const grade = await post('/api/ielts-grade', { essay: 'Education is very important for every country. However, many students in Pakistan face problems because schools are far from their homes. Moreover, poor families cannot buy books for their children. Therefore, the government should build more schools in villages. For example, in Shabqadar many girls leave education after matric because there is no college near them. In addition, teachers should be trained properly so that students learn modern skills. Furthermore, technology can help students study at home through mobile phones. On the other hand, technology alone cannot replace a good teacher. Consequently, both teachers and technology are needed together. In conclusion, education is the key to a bright future for Pakistan and every student deserves a fair chance to learn and succeed in life today.' });
    check('IELTS grader returns band', grade.status === 200 && typeof grade.data.overallBand === 'number');
    check('IELTS grader rejects short essay', (await post('/api/ielts-grade', { essay: 'too short' })).status === 400);
    const joinRes = await fetch(BASE + '/join/abc123', { redirect: 'manual' });
    check('join link redirects home', joinRes.status === 302);
    const bankRes = await fetch(BASE + '/data/question-bank.json');
    check('question bank NOT public', bankRes.status === 404);
} finally {
    server.kill();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
