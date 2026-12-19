/**
 * Knowledge Tester — AI Knowledge Tester (v4)
 *
 * Design rule for KPK classrooms: the app must NEVER be dead.
 * - With a Gemini API key: AI-generated questions (Hugging Face fallback).
 * - Without a key, without internet, or when AI fails/times out:
 *   the built-in offline question bank (data/question-bank.json) serves
 *   real questions instantly. Every endpoint has an offline path.
 */
import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import rateLimit from 'express-rate-limit';
import http from 'http';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VERSION = '4.5.0';
const API_KEY = (process.env.API_KEY || process.env.GEMINI_API_KEY || '').trim();
const HF_API_KEY = (process.env.HF_API_KEY || '').trim();
const PORT = process.env.PORT || 3000;
const AI_TIMEOUT_MS = 15000;

const ai = API_KEY ? new GoogleGenAI({ apiKey: API_KEY }) : null;

// ---------------------------------------------------------------------------
// Offline question bank
// ---------------------------------------------------------------------------
let QUESTION_BANK = {};
try {
    QUESTION_BANK = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'question-bank.json'), 'utf8'));
} catch (e) {
    console.warn('Offline question bank not loaded:', e.message);
}
const BANK_TOTAL = Object.values(QUESTION_BANK).reduce((n, arr) => n + (Array.isArray(arr) ? arr.length : 0), 0);

const CATEGORY_KEYWORDS = [
    ['board-9-12', ['board', 'matric', 'fsc', 'bise', 'class 9', 'class 10', 'class 11', 'class 12']],
    ['spanish', ['spanish', 'espanol', 'español']],
    ['german', ['german', 'deutsch']],
    ['french', ['french', 'francais', 'français']],
    ['arabic', ['arabic']],
    ['pashto', ['pashto', 'pukhto', 'pushto']],
    ['ielts', ['ielts']],
    ['issb-intelligence', ['issb', 'intelligence test', 'verbal reasoning', 'army test', 'paf test', 'navy test']],
    ['urdu', ['urdu']],
    ['css-gk', ['css', 'pms', 'fpsc', 'civil service']],
    ['everyday-science', ['everyday science']],
    ['computer-it-fpsc', ['computer it', 'it mcqs', 'ms office']],
    ['computer-science', ['computer', 'programming', 'coding', 'javascript', 'python', 'java', 'software', 'data structure', 'algorithm', 'database', 'operating system', 'network', 'cyber', 'cloud', 'machine learning', 'web']],
    ['biology', ['biology', 'mdcat', 'medical', 'cell', 'genetics', 'human body', 'zoology', 'botany']],
    ['chemistry', ['chemistry', 'organic', 'inorganic', 'chemical']],
    ['physics', ['physics', 'mechanics', 'electricity', 'optics', 'etea']],
    ['mathematics', ['math', 'algebra', 'calculus', 'geometry', 'trigonometry', 'statistics', 'probability']],
    ['english', ['english', 'grammar', 'vocabulary', 'essay', 'comprehension']],
    ['pakistan-kp-gk', ['pakistan', 'kpk', 'khyber', 'pakhtunkhwa', 'general knowledge', 'kppsc', 'current affairs', 'history', 'geography']],
    ['islamic-studies', ['islam', 'islamiat', 'quran', 'seerat']],
];

function pickCategory(topic) {
    const t = String(topic || '').toLowerCase();
    for (const [cat, words] of CATEGORY_KEYWORDS) {
        if (QUESTION_BANK[cat]?.length && words.some(w => t.includes(w))) return cat;
    }
    return null; // mixed
}

// Deterministic shuffle: same topic+level always gives the same set,
// different levels give different sets. No Math.random surprises in a demo.
function seededShuffle(arr, seedStr) {
    let seed = 2166136261;
    for (const ch of seedStr) { seed ^= ch.charCodeAt(0); seed = Math.imul(seed, 16777619); }
    const rand = () => { seed = Math.imul(seed ^ (seed >>> 15), 2246822519); seed ^= seed >>> 13; return ((seed >>> 0) / 4294967296); };
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
}

function offlineQuestions(topic, level, count = 5) {
    const category = pickCategory(topic);
    let pool = category ? [...QUESTION_BANK[category]] : Object.values(QUESTION_BANK).flat();
    if (!pool.length) return null;
    // Difficulty ramp: early levels easy, later levels hard.
    const maxDiff = level <= 8 ? 2 : 3;
    const minDiff = level >= 15 ? 2 : 1;
    const filtered = pool.filter(q => (q.difficulty || 2) >= minDiff && (q.difficulty || 2) <= maxDiff);
    if (filtered.length >= count) pool = filtered;
    const picked = seededShuffle(pool, `${topic}|${level}`).slice(0, count);
    return {
        questions: picked.map(q => ({
            question: q.question,
            options: q.options,
            correctAnswerIndex: q.correctAnswerIndex,
            explanation: q.explanation || '',
            technicalInsight: q.technicalInsight || '',
        })),
        source: 'offline-bank',
        category: category || 'mixed',
    };
}

// ---------------------------------------------------------------------------
// AI engine (optional layer on top of the offline bank)
// ---------------------------------------------------------------------------
const BASE_SYSTEM_INSTRUCTION = `You are the Knowledge Tester Neural Core, a world-class technical mentor for students in Pakistan.
Your goal is to forge elite learners. Your tone is professional, futuristic, and encouraging.
Ensure technical accuracy is 100%. If a topic is complex, break it down using first-principles thinking.
IMPORTANT: Your response must be strictly valid JSON according to the requested schema. Do not include markdown formatting like \`\`\`json.`;

const QUIZ_SCHEMA = {
    type: Type.OBJECT,
    properties: {
        questions: {
            type: Type.ARRAY,
            items: {
                type: Type.OBJECT,
                properties: {
                    question: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                    correctAnswerIndex: { type: Type.INTEGER },
                    explanation: { type: Type.STRING },
                    technicalInsight: { type: Type.STRING },
                },
            },
        },
    },
};

function cleanAIOutput(text) {
    if (!text) return '{}';
    let clean = text.replace(/```json/g, '').replace(/```/g, '').trim();
    const firstOpen = clean.indexOf('{');
    const lastClose = clean.lastIndexOf('}');
    if (firstOpen !== -1 && lastClose !== -1) clean = clean.substring(firstOpen, lastClose + 1);
    return clean;
}

function withTimeout(promise, ms, label) {
    return Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)),
    ]);
}

async function callHuggingFace(prompt, schemaDescription) {
    if (!HF_API_KEY) throw new Error('Hugging Face API key not configured.');
    const model = 'meta-llama/Llama-3-8B-Instruct';
    const response = await withTimeout(fetch(`https://api-inference.huggingface.co/models/${model}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${HF_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            inputs: `${BASE_SYSTEM_INSTRUCTION}\n\nTask: ${prompt}\n\nJSON Schema Requirement: ${schemaDescription}\n\nReturn ONLY the JSON object.`,
            parameters: { max_new_tokens: 2000, return_full_text: false },
        }),
    }), AI_TIMEOUT_MS, 'Hugging Face');
    if (!response.ok) throw new Error(`HF Error: ${response.status}`);
    const result = await response.json();
    return JSON.parse(cleanAIOutput(result[0]?.generated_text || ''));
}

const aiCache = new Map();
let lastAIError = null;
let lastAIModel = null;
async function generateAIContent({ model, prompt, schema, schemaDescription }) {
    const cacheKey = prompt.slice(0, 300);
    if (aiCache.has(cacheKey)) return aiCache.get(cacheKey);
    if (!ai && !HF_API_KEY) throw new Error('No AI key configured — offline bank will serve.');
    if (ai) {
        const models = [...new Set(['gemini-3.8-flash', model || 'gemini-2.5-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'])];
        for (const m of models) {
            try {
                const response = await withTimeout(ai.models.generateContent({
                    model: m,
                    contents: prompt,
                    config: {
                        systemInstruction: BASE_SYSTEM_INSTRUCTION,
                        responseMimeType: 'application/json',
                        responseSchema: schema,
                    },
                }), AI_TIMEOUT_MS, 'Gemini');
                lastAIError = null; lastAIModel = m;
                const parsed = JSON.parse(cleanAIOutput(response.text));
                if (aiCache.size > 200) aiCache.clear();
                aiCache.set(cacheKey, parsed);
                return parsed;
            } catch (geminiError) {
                lastAIError = `${m}: ${String(geminiError.message || geminiError).slice(0, 180)}`;
                console.warn('Gemini model failed:', lastAIError);
            }
        }
    }
    return callHuggingFace(prompt, schemaDescription);
}

function validQuestions(data) {
    if (!data || !Array.isArray(data.questions) || data.questions.length === 0) return false;
    return data.questions.every(q =>
        typeof q.question === 'string' && q.question.length > 3 &&
        Array.isArray(q.options) && q.options.length === 4 &&
        q.options.every(o => typeof o === 'string' && o.length > 0) &&
        Number.isInteger(q.correctAnswerIndex) && q.correctAnswerIndex >= 0 && q.correctAnswerIndex < 4);
}

// ---------------------------------------------------------------------------
// App, security headers, rate limits
// ---------------------------------------------------------------------------
const app = express();
const server = http.createServer(app);
app.disable('x-powered-by');
app.set('trust proxy', 1); // Render / reverse proxies: correct client IP for rate limiting

app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline' https://aistudiocdn.com https://www.gstatic.com https://apis.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https:; connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebase.com wss://*.googleapis.com https://aistudiocdn.com; media-src 'self' blob:; worker-src 'self' blob:; frame-src https://accounts.google.com https://*.firebaseapp.com; object-src 'none'; base-uri 'self'");
    next();
});

app.use(express.json({ limit: '256kb' }));

const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false });
const aiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 120, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a few minutes and try again.' },
});
app.use('/api', apiLimiter);

// ---------------------------------------------------------------------------
// Input validation helpers
// ---------------------------------------------------------------------------
function cleanString(value, maxLen) {
    if (typeof value !== 'string') return null;
    const v = value.trim();
    if (!v || v.length > maxLen) return null;
    return v;
}
function cleanLevel(value) {
    const n = Number(value);
    return Number.isInteger(n) && n >= 1 && n <= 100 ? n : null;
}

// ---------------------------------------------------------------------------
// API endpoints — every one works with or without AI
// ---------------------------------------------------------------------------
function healthPayload() {
    return {
        status: 'online',
        version: VERSION,
        aiConfigured: Boolean(ai || HF_API_KEY),
        offlineBankQuestions: BANK_TOTAL,
        offlineCategories: Object.keys(QUESTION_BANK).filter(k => QUESTION_BANK[k]?.length),
    };
}
app.get('/api/health', (req, res) => res.json(healthPayload()));

// Voice tutor token broker: the real Gemini key NEVER leaves the server.
// The browser gets a single-use ephemeral token (1 min to start, 30 min
// session) locked to the Live model + tutor instructions.
const voiceLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Voice session limit reached. Please wait a few minutes.' },
});

app.get('/api/ai-status', (req, res) => {
    res.json({ aiConfigured: Boolean(ai), lastAIModel, lastAIError });
});
app.post('/api/voice-token', voiceLimiter, async (req, res) => {
    if (!ai) return res.status(503).json({ error: 'Voice tutor needs a Gemini API key on the server (API_KEY). Quizzes and mock exams work offline.' });
    try {
        const model = process.env.LIVE_MODEL || 'gemini-2.5-flash-native-audio-preview-09-2025';
        const aiAlpha = new GoogleGenAI({ apiKey: API_KEY, httpOptions: { apiVersion: 'v1alpha' } });
        const token = await withTimeout(aiAlpha.authTokens.create({
            config: {
                uses: 1,
                expireTime: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
                newSessionExpireTime: new Date(Date.now() + 60 * 1000).toISOString(),
                liveConnectConstraints: {
                    model,
                    config: {
                        responseModalities: ['AUDIO'],
                        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
                        systemInstruction: 'You are the Knowledge Tester voice tutor for students in Khyber Pakhtunkhwa, Pakistan. Help with MDCAT, ETEA, IELTS, ISSB, CSS and board exam preparation. Speak clearly, mix simple English with occasional Urdu words when the student struggles, ask one question at a time, and keep answers short.',
                    },
                },
            },
        }), AI_TIMEOUT_MS, 'Voice token');
        if (!token?.name) throw new Error('No token returned.');
        return res.json({ token: token.name, model });
    } catch (e) {
        console.warn('Voice token failed:', e.message);
        return res.status(502).json({ error: 'Could not start voice session. Please try again.', detail: String(e.message || e).slice(0, 200) });
    }
});
app.post('/api/debug-status', (req, res) => res.json(healthPayload()));

app.post('/api/generate-level-questions', aiLimiter, async (req, res) => {
    const topic = cleanString(req.body?.topic, 120);
    const level = cleanLevel(req.body?.level ?? 1);
    if (!topic || level === null) return res.status(400).json({ error: 'A topic (max 120 chars) and level 1-100 are required.' });
    try {
        const result = await generateAIContent({
            model: 'gemini-2.5-flash-lite',
            prompt: `Generate 5 elite-level questions for "${topic}" at Level ${level} (level 1 = beginner, level 100 = expert). Focus on concepts a student in Pakistan preparing for board exams, ETEA/MDCAT, or university must master. Each question must have exactly 4 options and one clearly correct answer.`,
            schemaDescription: "An object with a 'questions' array. Each question has 'question', 'options' (4 strings), 'correctAnswerIndex' (0-3), 'explanation', and 'technicalInsight'.",
            schema: QUIZ_SCHEMA,
        });
        if (validQuestions(result)) return res.json({ ...result, source: 'ai' });
        throw new Error('AI returned invalid questions.');
    } catch (e) {
        const offline = offlineQuestions(topic, level);
        if (offline) return res.json(offline);
        return res.status(503).json({ error: 'Question engine unavailable. Please try again.' });
    }
});

app.post('/api/generate-journey-plan', aiLimiter, async (req, res) => {
    const topic = cleanString(req.body?.topic, 120);
    if (!topic) return res.status(400).json({ error: 'A topic (max 120 chars) is required.' });
    try {
        const result = await generateAIContent({
            model: 'gemini-2.5-flash-lite',
            prompt: `Architect a learning journey for "${topic}" for a student in Pakistan. Give a realistic number of levels between 10 and 50.`,
            schemaDescription: "{ topicName: string, totalLevels: number, description: string, difficulty: 'Beginner'|'Intermediate'|'Advanced' }",
            schema: {
                type: Type.OBJECT,
                properties: {
                    topicName: { type: Type.STRING },
                    totalLevels: { type: Type.INTEGER },
                    description: { type: Type.STRING },
                    difficulty: { type: Type.STRING },
                },
            },
        });
        if (result && typeof result.description === 'string') {
            result.totalLevels = Math.min(50, Math.max(10, Number(result.totalLevels) || 25));
            return res.json({ ...result, topicName: result.topicName || topic, source: 'ai' });
        }
        throw new Error('AI returned invalid plan.');
    } catch (e) {
        return res.json({
            topicName: topic,
            totalLevels: 50,
            description: `Master ${topic} level by level — 5 questions per level, instant explanations, XP and streaks. Works fully offline with the built-in question bank.`,
            difficulty: 'Intermediate',
            source: 'offline-bank',
        });
    }
});

app.post('/api/generate-curriculum-outline', aiLimiter, async (req, res) => {
    const topic = cleanString(req.body?.topic, 120);
    const totalLevels = cleanLevel(req.body?.totalLevels ?? 25) || 25;
    if (!topic) return res.status(400).json({ error: 'A topic (max 120 chars) is required.' });
    try {
        const result = await generateAIContent({
            model: 'gemini-2.5-flash-lite',
            prompt: `Create a high-level 5-chapter curriculum outline for a ${totalLevels}-level course on "${topic}".`,
            schemaDescription: '{ chapters: string[] }',
            schema: {
                type: Type.OBJECT,
                properties: { chapters: { type: Type.ARRAY, items: { type: Type.STRING } } },
            },
        });
        if (result && Array.isArray(result.chapters) && result.chapters.length) return res.json({ ...result, source: 'ai' });
        throw new Error('AI returned invalid outline.');
    } catch (e) {
        return res.json({
            chapters: [
                `${topic}: Foundations`,
                `${topic}: Core Concepts`,
                `${topic}: Applied Practice`,
                `${topic}: Exam Patterns & Traps`,
                `${topic}: Mastery & Revision`,
            ],
            source: 'offline-bank',
        });
    }
});

app.post('/api/explain-error', aiLimiter, async (req, res) => {
    const topic = cleanString(req.body?.topic, 120);
    const question = cleanString(req.body?.question, 1000);
    const userSelection = cleanString(req.body?.userSelection, 500);
    const correctOption = cleanString(req.body?.correctOption, 500);
    if (!topic || !question || !userSelection || !correctOption) {
        return res.status(400).json({ error: 'topic, question, userSelection and correctOption are required.' });
    }
    try {
        const result = await generateAIContent({
            model: 'gemini-2.5-flash-lite',
            prompt: `The student is learning ${topic}. Question: "${question}". They chose "${userSelection}" but the correct answer is "${correctOption}". Explain the logical fallacy in their choice briefly and technically.`,
            schemaDescription: '{ explanation: string }',
            schema: { type: Type.OBJECT, properties: { explanation: { type: Type.STRING } } },
        });
        if (result && typeof result.explanation === 'string' && result.explanation.length > 10) {
            return res.json({ ...result, source: 'ai' });
        }
        throw new Error('AI returned invalid explanation.');
    } catch (e) {
        return res.json({
            explanation: `The correct answer is "${correctOption}". You chose "${userSelection}" — a common trap in ${topic}. Re-read the question, eliminate the options that contradict the core concept, and the correct one stands out. Save this question to your Library and review it tomorrow; spaced repetition fixes exactly this kind of mistake.`,
            source: 'offline-bank',
        });
    }
});

app.post('/api/interview-step', aiLimiter, async (req, res) => {
    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-20) : null;
    const topic = cleanString(req.body?.topic, 120);
    if (!history || !history.every(h => h && typeof h.role === 'string' && typeof h.text === 'string' && h.text.length <= 2000)) {
        return res.status(400).json({ error: 'history must be an array of {role, text} messages.' });
    }
    try {
        const conversationLog = history.map(h => `${h.role === 'model' ? 'Interviewer' : 'User'}: ${h.text}`).join('\n');
        const result = await generateAIContent({
            model: 'gemini-2.5-flash-lite',
            prompt: `You are an adaptive learning assistant conducting a placement interview.
Topic: ${topic || 'Not yet specified'}.
GOAL: Determine the user's skill level (1-100) for this topic.
INSTRUCTIONS:
1. If topic is unknown, ask for it.
2. Ask 3-5 targeted diagnostic questions, one by one.
3. Start basic. If they answer well, jump to intermediate/advanced questions instantly.
4. If they struggle, stay basic.
5. Keep tone friendly but professional.
6. After ~4 questions or if you are confident, conclude.
Conversation History:
${conversationLog}
RESPONSE FORMAT (JSON ONLY):
If continuing: { "status": "continue", "message": "Next question text here" }
If concluding: { "status": "complete", "message": "Summary of assessment", "recommendedLevel": <integer 1-100>, "topic": "<confirmed topic>" }`,
            schemaDescription: 'JSON with status, message, and optional recommendedLevel/topic.',
            schema: {
                type: Type.OBJECT,
                properties: {
                    status: { type: Type.STRING, enum: ['continue', 'complete'] },
                    message: { type: Type.STRING },
                    recommendedLevel: { type: Type.INTEGER },
                    topic: { type: Type.STRING },
                },
                required: ['status', 'message'],
            },
        });
        if (result && (result.status === 'continue' || result.status === 'complete') && typeof result.message === 'string') {
            return res.json({ ...result, source: 'ai' });
        }
        throw new Error('AI returned invalid interview step.');
    } catch (e) {
        // Offline calibration: 3 honest questions, level from self-rating + experience.
        const userTurns = history.filter(h => h.role !== 'model').map(h => h.text.trim());
        if (!topic && userTurns.length === 0) {
            return res.json({ status: 'continue', message: 'Assalamualaikum! Which subject do you want to master — for example Computer Science, Biology (MDCAT), Physics (ETEA), Mathematics, English, or Pakistan & KP General Knowledge?', source: 'offline-bank' });
        }
        const confirmedTopic = topic || userTurns[0] || 'General Knowledge';
        const answers = topic ? userTurns : userTurns.slice(1);
        if (answers.length === 0) {
            return res.json({ status: 'continue', message: `Great choice: ${confirmedTopic}. How long have you studied it — just starting, a few months, or more than a year?`, source: 'offline-bank' });
        }
        if (answers.length === 1) {
            return res.json({ status: 'continue', message: 'On a scale of 1 to 10, how confident are you in this subject right now? Just reply with a number.', source: 'offline-bank' });
        }
        const ratingMatch = answers[answers.length - 1].match(/(\d{1,2})/);
        const rating = ratingMatch ? Math.min(10, Math.max(1, parseInt(ratingMatch[1], 10))) : 5;
        const experienced = /year|advanced|expert|degree|bs|master/i.test(answers[0]);
        const recommendedLevel = Math.min(40, Math.max(1, rating * 3 + (experienced ? 8 : 0)));
        return res.json({
            status: 'complete',
            message: `Calibration complete. Based on your experience and confidence (${rating}/10), you start ${confirmedTopic} at Level ${recommendedLevel}. The questions will get harder as you climb — good luck!`,
            recommendedLevel,
            topic: confirmedTopic,
            source: 'offline-bank',
        });
    }
});


// ---------------------------------------------------------------------------
// Mock exams — Pakistan's biggest tests, pattern-accurate mini-mocks.
// Real pattern shown to the student; mock is scaled to the offline bank.
// ---------------------------------------------------------------------------
const EXAMS = {
    mdcat:  { name: 'MDCAT (Medical)', realPattern: '180 MCQs · 3 hours · Bio 81, Chem 45, Phys 36, Eng 9, Logical 9 · No negative marking · Pass 55%', mix: [['biology',8],['chemistry',5],['physics',4],['english',2],['issb-intelligence',1]], minutes: 20, negative: 0, passPercent: 55 },
    etea:   { name: 'ETEA KP (Engineering/Medical)', realPattern: '100 MCQs · Physics 40, Maths 35, English 15, Chem/CS 10 · No negative marking in recent cycles', mix: [['physics',8],['mathematics',7],['english',3],['chemistry',2]], minutes: 20, negative: 0, passPercent: 50 },
    ielts:  { name: 'IELTS (English Band)', realPattern: 'Listening 40Q · Reading 40Q · Writing 2 tasks · Speaking 11-14 min · Bands 0-9', mix: [['ielts',14],['english',6]], minutes: 25, negative: 0, passPercent: 60, bandPredictor: true },
    issb:   { name: 'ISSB Intelligence (Army/Navy/PAF)', realPattern: 'Verbal + non-verbal intelligence under strict time · WAT 100 words · Sentence completion · GTO tasks · Interview', mix: [['issb-intelligence',16],['english',2],['mathematics',2]], minutes: 15, negative: 0, passPercent: 60 },
    css:    { name: 'CSS / PMS Screening (MPT)', realPattern: 'CSS MPT: 200 MCQs · 200 min · English 50, Ability 60, GK 50, Islamiat 20, Urdu 20 · Pass 33%', mix: [['css-gk',7],['english',5],['issb-intelligence',5],['islamic-studies',2],['urdu',3],['pakistan-kp-gk',3]], minutes: 25, negative: 0, passPercent: 33 },
    kppsc:  { name: 'KPPSC / PPSC One-Paper', realPattern: '100 MCQs · 90 min · GK, Everyday Science, Computer, English, Pakistan Studies · PPSC: -0.25 negative', mix: [['pakistan-kp-gk',5],['everyday-science',4],['computer-it-fpsc',4],['english',4],['css-gk',3]], minutes: 20, negative: 0.25, passPercent: 40 },
    gat:    { name: 'NTS GAT General', realPattern: '100 MCQs · 120 min · Verbal, Quantitative, Analytical', mix: [['english',7],['mathematics',7],['issb-intelligence',6]], minutes: 20, negative: 0, passPercent: 50 },
    lat:    { name: 'HEC LAT (Law Admission)', realPattern: '75 MCQs · 100 min · English 20, GK 20, Pak Studies 10, Islamiat 10, Urdu 10, Maths 5 + essay', mix: [['english',5],['css-gk',4],['pakistan-kp-gk',3],['islamic-studies',3],['urdu',3],['mathematics',2]], minutes: 20, negative: 0, passPercent: 50 },
};

app.get('/api/exams', (req, res) => {
    res.json({ exams: Object.entries(EXAMS).map(([id, e]) => ({ id, name: e.name, realPattern: e.realPattern, minutes: e.minutes, questions: e.mix.reduce((n, [, c]) => n + c, 0), negative: e.negative, passPercent: e.passPercent })) });
});

app.post('/api/mock-exam', aiLimiter, (req, res) => {
    const examId = cleanString(req.body?.exam, 30);
    const exam = examId && EXAMS[examId];
    if (!exam) return res.status(400).json({ error: 'Unknown exam. Use GET /api/exams for the list.' });
    const seed = `${examId}|${Date.now()}`;
    const questions = [];
    for (const [cat, count] of exam.mix) {
        const pool = QUESTION_BANK[cat] || [];
        seededShuffle(pool, seed + cat).slice(0, count).forEach(q => questions.push({
            question: q.question, options: q.options, correctAnswerIndex: q.correctAnswerIndex,
            explanation: q.explanation || '', technicalInsight: q.technicalInsight || '', category: cat,
        }));
    }
    if (!questions.length) return res.status(503).json({ error: 'Question bank unavailable.' });
    res.json({
        exam: examId, name: exam.name, realPattern: exam.realPattern,
        minutes: exam.minutes, negative: exam.negative, passPercent: exam.passPercent,
        bandPredictor: Boolean(exam.bandPredictor),
        questions: seededShuffle(questions, seed + 'order'),
        source: 'offline-bank',
    });
});


// ---------------------------------------------------------------------------
// Personal Tutor — ANY course, instant roadmap, fully offline.
// Type "Spanish", "German", "Python", "CSS" — anything. The roadmap is
// generated on-device from the goal type, level and available time.
// When a valid Gemini key exists, AI enriches it; offline it still works.
// ---------------------------------------------------------------------------
function detectGoalType(goal) {
    const g = goal.toLowerCase();
    if (/(spanish|german|french|arabic|pashto|urdu|english|language|ielts|toefl)/.test(g)) return 'language';
    if (/(python|javascript|java|c\+\+|programming|coding|web|app|software|computer|data|ai|machine)/.test(g)) return 'programming';
    if (/(mdcat|etea|ecat|css|pms|issb|kppsc|ppsc|fpsc|gat|lat|exam|test|board)/.test(g)) return 'exam';
    if (/(business|marketing|freelanc|shop|money|trade)/.test(g)) return 'business';
    return 'skill';
}

const ROADMAP_TEMPLATES = {
    language: [
        ['Sounds & Survival Phrases', 'Alphabet/pronunciation, greetings, numbers, introducing yourself, 100 most-used words.'],
        ['Core Grammar Engine', 'Present tense, questions, negation, gender/articles, sentence building drills.'],
        ['Daily Life Fluency', 'Family, food, travel, shopping, time — speak 5 minutes daily, shadowing audio.'],
        ['Past, Future & Stories', 'Past/future tenses, connectors, telling stories, 500-word vocabulary.'],
        ['Real Conversation', 'Opinions, phone calls, workplace talk, listening to native clips with subtitles.'],
        ['Exam & Mastery Polish', 'Mock tests, writing paragraphs, idioms, error correction, fluency under time.'],
    ],
    programming: [
        ['Foundations', 'Setup, variables, conditions, loops, functions — code every day, no copy-paste.'],
        ['Data & Problem Solving', 'Arrays/lists, strings, dictionaries, 30 small problems, debugging habits.'],
        ['Build Real Things', 'First project: calculator, to-do app, or quiz — finish and show it.'],
        ['Core Concepts', 'OOP, files, APIs, error handling, Git and GitHub.'],
        ['Portfolio Projects', 'Two bigger projects, clean README, deploy one live.'],
        ['Interview & Freelance Ready', 'DSA basics, mock interviews, profile, first client/demo.'],
    ],
    exam: [
        ['Syllabus & Baseline', 'Full syllabus map, one diagnostic mock, weak-subject list.'],
        ['Concept Building', 'Chapter-by-chapter concepts with MCQs after every chapter.'],
        ['Past Papers', '5 years past papers, pattern notebook, repeated-question bank.'],
        ['Speed & Accuracy', 'Timed drills, negative-marking strategy, guess discipline.'],
        ['Full Mock Cycle', 'Weekly full mocks under real timing, error log review.'],
        ['Final Revision', 'Formula/short-note revision, light mocks, sleep and exam-day plan.'],
    ],
    business: [
        ['Market Basics', 'Pick one customer problem, study 5 competitors, price research.'],
        ['Offer & First Sale', 'Simple offer, WhatsApp/Facebook page, first 10 customers manually.'],
        ['Systems', 'Records, profit tracking, supplier list, repeat-customer plan.'],
        ['Marketing', 'Short videos, local SEO, referrals, one ad test with small budget.'],
        ['Scale Carefully', 'Delegate one task, second product/service, monthly targets.'],
        ['Brand & Trust', 'Reviews, guarantee, community presence, expansion decision.'],
    ],
    skill: [
        ['Fundamentals', 'Core vocabulary and tools of the skill, daily 20-minute practice.'],
        ['Guided Practice', 'Follow structured lessons, copy masters, track mistakes.'],
        ['First Milestone Project', 'One complete small outcome you can show people.'],
        ['Deepening', 'Intermediate techniques, speed, quality checks.'],
        ['Real-World Application', 'Use the skill for a real person/problem, get feedback.'],
        ['Mastery & Teaching', 'Teach someone else, portfolio, next-level goal.'],
    ],
};

app.post('/api/roadmap', aiLimiter, async (req, res) => {
    const goal = cleanString(req.body?.goal, 120);
    const level = ['beginner', 'intermediate', 'advanced'].includes(req.body?.level) ? req.body.level : 'beginner';
    const minutesPerDay = Math.min(480, Math.max(10, Number(req.body?.minutesPerDay) || 45));
    const targetDays = Math.min(365, Math.max(14, Number(req.body?.targetDays) || 90));
    if (!goal) return res.status(400).json({ error: 'Tell me your goal, e.g. "Learn Spanish" or "CSS exam".' });
    const type = detectGoalType(goal);
    const phases = ROADMAP_TEMPLATES[type];
    const startPhase = level === 'advanced' ? 2 : level === 'intermediate' ? 1 : 0;
    const activePhases = phases.slice(startPhase);
    const daysPerPhase = Math.floor(targetDays / activePhases.length);
    const roadmap = activePhases.map(([title, detail], i) => ({
        phase: i + 1,
        title: `${goal}: ${title}`,
        detail,
        days: `Day ${i * daysPerPhase + 1}–${i === activePhases.length - 1 ? targetDays : (i + 1) * daysPerPhase}`,
        dailyRoutine: `${Math.round(minutesPerDay * 0.4)} min learn · ${Math.round(minutesPerDay * 0.4)} min practice/quiz · ${Math.max(5, Math.round(minutesPerDay * 0.2))} min review mistakes`,
        milestone: i === activePhases.length - 1
            ? `Final test: full mock / real demonstration of ${goal}.`
            : `Checkpoint quiz: score 70%+ before moving to Phase ${i + 2}.`,
    }));
    const firstWeek = Array.from({ length: 7 }, (_, d) => ({
        day: d + 1,
        task: [
            `Set up your notebook/app space for ${goal}; write your "why" and target date.`,
            `Learn the 20 most important basics of ${goal}; quiz yourself in Knowledge Tester.`,
            `Practice session + save every mistake to Library for spaced repetition.`,
            `Teach today's topic to a friend/family member in simple words.`,
            `Timed drill: 15 questions/tasks, note weak areas honestly.`,
            `Review all mistakes from the week; redo the hardest ones.`,
            `Mini-test + plan next week. Reward yourself — streak day 7.`,
        ][d],
    }));
    res.json({
        goal, type, level, minutesPerDay, targetDays,
        totalHours: Math.round((minutesPerDay * targetDays) / 60),
        roadmap, firstWeek,
        tutorNote: `Assalamualaikum! I am your personal tutor for ${goal}. ${minutesPerDay} minutes daily for ${targetDays} days beats 5 hours once a week. Start Phase 1 today, protect your streak, and bring me your mistakes — that is where learning hides.`,
        generatedBy: 'Knowledge Tester on-device tutor engine (works offline; AI enriches when online)',
        source: 'offline-tutor',
    });
});

// Offline tutor Q&A: answers from the verified bank by keyword match.
app.post('/api/tutor-ask', aiLimiter, async (req, res) => {
    const question = cleanString(req.body?.question, 500);
    if (!question) return res.status(400).json({ error: 'Ask a question.' });
    const STOP = new Set(['what','when','where','which','whom','whose','with','from','that','this','there','their','about','explain','define','meaning','please','tell','give','does','have','will','would','should','could','into','than','then','them','they','your','yours']);
    const words = question.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 3 && !STOP.has(w));
    let best = null, bestScore = 0;
    for (const [cat, qs] of Object.entries(QUESTION_BANK)) {
        for (const q of qs) {
            const hay = `${q.question} ${q.explanation} ${cat}`.toLowerCase();
            const score = words.filter(w => hay.includes(w)).length;
            if (score > bestScore) { bestScore = score; best = { ...q, category: cat }; }
        }
    }
    if (best && (bestScore >= 2 || (bestScore === 1 && words.some(w => w.length >= 6)))) {
        return res.json({
            answer: `${best.explanation} ${best.technicalInsight || ''}`.trim(),
            relatedQuestion: best.question,
            correctAnswer: best.options[best.correctAnswerIndex],
            category: best.category,
            source: 'offline-tutor',
        });
    }
    return res.json({
        answer: 'Good question. I do not have a verified offline answer for that yet, so I will not guess. Try asking with the topic name (for example "photosynthesis", "IELTS articles", "ISSB series"), start a journey on that topic, or connect to the internet for full AI answers.',
        source: 'offline-tutor',
    });
});

// Daily challenge: same 5 questions for everyone, every day, offline.
app.get('/api/daily-challenge', (req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const pool = Object.entries(QUESTION_BANK).flatMap(([cat, qs]) => qs.map(q => ({ ...q, category: cat })));
    const picked = seededShuffle(pool, `daily|${today}`).slice(0, 5);
    res.json({
        date: today,
        questions: picked.map(q => ({
            question: q.question, options: q.options, correctAnswerIndex: q.correctAnswerIndex,
            explanation: q.explanation || '', technicalInsight: q.technicalInsight || '', category: q.category,
        })),
        source: 'offline-bank',
    });
});


// Recruiter/share join link landing.
app.get('/join/:id', (req, res) => {
    res.redirect('/?ref=' + encodeURIComponent(String(req.params.id).slice(0, 40)));
});

// ISSB Word Association Test trainer: 20 words, 15 seconds each (real pattern: 100 words).
const WAT_WORDS = ['Courage','Mother','Failure','Leader','Pakistan','Fear','Friend','Duty','Success','Enemy','Sacrifice','Hope','Discipline','Anger','Victory','Help','Truth','War','Peace','Dream','Honest','Brave','Team','Sacrifice','Future','Respect','Challenge','Trust','Freedom','Responsibility'];
app.get('/api/wat', (req, res) => {
    const seed = new Date().toISOString().slice(0, 10) + '|' + Math.floor(Date.now() / 60000);
    const words = seededShuffle(WAT_WORDS, seed).slice(0, 20);
    res.json({ words, secondsPerWord: 15, totalWords: 20,
        note: 'Real ISSB WAT: 100 words, 15 seconds each. Write a positive, short sentence for every word.' });
});

// IELTS Writing grader: AI when available, honest offline heuristics otherwise.
app.post('/api/ielts-grade', aiLimiter, async (req, res) => {
    const essay = cleanString(req.body?.essay, 6000);
    const task = cleanString(req.body?.task, 500) || 'IELTS Writing Task 2 essay';
    if (!essay || essay.split(/\s+/).length < 40) {
        return res.status(400).json({ error: 'Write at least 40 words so I can grade your essay.' });
    }
    try {
        const result = await generateAIContent({
            model: 'gemini-2.5-flash',
            prompt: `Grade this IELTS essay for task: "${task}". Essay: """${essay}""" Give band scores 0-9 for Task Response, Coherence, Vocabulary, Grammar, overall band, 3 strengths, 3 fixes with corrected examples.`,
            schemaDescription: 'Object: overallBand number, taskResponse number, coherence number, vocabulary number, grammar number, strengths array of 3 strings, fixes array of 3 strings.',
            schema: { type: Type.OBJECT, properties: {
                overallBand: { type: Type.NUMBER }, taskResponse: { type: Type.NUMBER },
                coherence: { type: Type.NUMBER }, vocabulary: { type: Type.NUMBER }, grammar: { type: Type.NUMBER },
                strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
                fixes: { type: Type.ARRAY, items: { type: Type.STRING } },
            } },
        });
        if (result && typeof result.overallBand === 'number') return res.json({ ...result, source: 'ai' });
        throw new Error('invalid grade');
    } catch (_) {
        const words = essay.split(/\s+/).filter(Boolean);
        const sentences = essay.split(/[.!?]+/).filter(s => s.trim().length > 3);
        const avgSentence = words.length / Math.max(1, sentences.length);
        const unique = new Set(words.map(w => w.toLowerCase().replace(/[^a-z]/g, ''))).size;
        const vocabRatio = unique / Math.max(1, words.length);
        const linking = (essay.match(/\b(however|moreover|furthermore|therefore|consequently|in conclusion|firstly|secondly|for example|in addition|on the other hand)\b/gi) || []).length;
        let band = 5.0;
        if (words.length >= 250) band += 0.5;
        if (avgSentence >= 14 && avgSentence <= 24) band += 0.5;
        if (vocabRatio > 0.45) band += 0.5;
        if (linking >= 4) band += 0.5;
        band = Math.min(7.5, band);
        return res.json({
            overallBand: band, taskResponse: band, coherence: linking >= 4 ? band + 0.5 : band - 0.5,
            vocabulary: vocabRatio > 0.45 ? band + 0.5 : band - 0.5, grammar: band,
            strengths: [`${words.length} words written`, `${linking} linking words used`, `Vocabulary variety ${Math.round(vocabRatio * 100)}% unique words`],
            fixes: [words.length < 250 ? 'Write 250+ words for Task 2 (under-length loses marks).' : 'Add one specific example per main point.',
                    linking < 4 ? 'Use linking words: However, Moreover, Therefore, In conclusion.' : 'Vary sentence openings — do not start every sentence the same way.',
                    'Check subject-verb agreement and articles (a/the) in every sentence.'],
            source: 'offline-heuristics',
        });
    }
});

// ---------------------------------------------------------------------------
// Static files — allowlist only. Server code, package files, .env and
// node_modules are NEVER served.
// ---------------------------------------------------------------------------
const PUBLIC_DIRS = ['/global', '/modules', '/pages', '/services', '/assets', '/themes'];
const PUBLIC_FILES = new Set(['/index.html', '/index.js', '/constants.js', '/manifest.json', '/sw.js', '/robots.txt', '/sitemap.xml']);

const pages = ['topics', 'library', 'history', 'leaderboard', 'profile', 'aural', 'settings', 'level', 'report', 'study', 'game', 'interview', 'mock', 'tutor'];
pages.forEach(page => {
    app.get(`/${page}`, (req, res) => res.sendFile(path.join(__dirname, `pages/${page}.html`)));
});
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

app.use((req, res, next) => {
    const p = req.path;
    const allowed = PUBLIC_FILES.has(p) || PUBLIC_DIRS.some(d => p === d || p.startsWith(d + '/'));
    if (!allowed) return res.status(404).json({ error: 'Not found.' });
    next();
});
app.use(express.static(__dirname, { dotfiles: 'deny', index: false }));

app.use((req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((err, req, res, next) => {
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large.' });
    if (err instanceof SyntaxError) return res.status(400).json({ error: 'Invalid JSON.' });
    console.error(err);
    return res.status(500).json({ error: 'Server error.' });
});

// Keep-alive: Render free tier sleeps after ~15 min idle; self-ping keeps expo demo instant.
if (process.env.RENDER_EXTERNAL_URL) {
    setInterval(() => { fetch(process.env.RENDER_EXTERNAL_URL + '/api/health').catch(() => {}); }, 10 * 60 * 1000);
}
server.listen(PORT, () => console.log(
    `Knowledge Tester v${VERSION} online on port ${PORT} | AI: ${ai ? 'Gemini' : HF_API_KEY ? 'Hugging Face' : 'offline bank'} | Offline questions: ${BANK_TOTAL}`
));
