const API_BASE_URL = '/api';

async function postToServer(endpoint, body, retryCount = 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
        const response = await fetch(`${API_BASE_URL}${endpoint}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: controller.signal,
        });
        if (!response.ok) {
            if (response.status >= 500 && retryCount > 0) return postToServer(endpoint, body, retryCount - 1);
            throw new Error(`Server status: ${response.status}`);
        }
        return await response.json();
    } catch (error) {
        console.error(`Neural Link Error [${endpoint}]:`, error);
        return null;
    } finally {
        clearTimeout(timer);
    }
}

/**
 * KPK-first study tracks. Every track maps to the server offline
 * question bank, so each one works with no API key and no internet.
 */
export const STUDY_TRACKS = [
    { name: 'Computer Science', description: 'BS CS core: programming, data structures, OS, networks, databases.', styleClass: 'topic-programming', interest: 'technology' },
    { name: 'Biology — MDCAT', description: 'Cell biology, genetics and human physiology for MDCAT and FSc.', styleClass: 'topic-biology', interest: 'medical' },
    { name: 'Physics — ETEA', description: 'Mechanics, electricity and optics for ETEA, board and FSc.', styleClass: 'topic-space', interest: 'engineering' },
    { name: 'Chemistry — MDCAT & FSc', description: 'Atomic structure, bonding and organic basics, exam style.', styleClass: 'topic-ecology', interest: 'medical' },
    { name: 'Mathematics — Board & ETEA', description: 'Algebra, calculus, probability and matrices with worked logic.', styleClass: 'topic-finance', interest: 'engineering' },
    { name: 'English Grammar & Vocabulary', description: 'Grammar, sentence correction and vocabulary for every exam.', styleClass: 'topic-arts', interest: 'general' },
    { name: 'Pakistan & KP General Knowledge', description: 'Pakistan and Khyber Pakhtunkhwa GK for KPPSC and competitive exams.', styleClass: 'topic-philosophy', interest: 'general' },
    { name: 'Islamic Studies', description: 'Islamiat essentials for board and competitive examinations.', styleClass: 'topic-medicine', interest: 'general' },
    { name: 'Cybersecurity', description: 'Security fundamentals, threats and defence. AI-powered when online.', styleClass: 'topic-robotics', interest: 'technology' },
    { name: 'IELTS English', description: 'Band 5.5-7.5 grammar, academic vocabulary and reading skills.', styleClass: 'topic-arts', interest: 'general' },
    { name: 'ISSB Intelligence', description: 'Verbal reasoning, series, coding and analogies for Army/Navy/PAF officer selection.', styleClass: 'topic-space', interest: 'defence' },
    { name: 'CSS / PMS General Knowledge', description: 'Pakistan affairs, world GK and everyday science for civil service screening.', styleClass: 'topic-philosophy', interest: 'general' },
    { name: 'Urdu — ادب و قواعد', description: 'Iqbal, Ghalib, Faiz and Urdu grammar for board, CSS and LAT.', styleClass: 'topic-ecology', interest: 'general' },
    { name: 'Everyday Science', description: 'FPSC/KPPSC everyday science: body, inventions, units and space.', styleClass: 'topic-biology', interest: 'general' },
    { name: 'Board 9-12 (BISE KP)', description: 'Matric & FSc board MCQs: Maths, Physics, Chemistry, Biology, English, Pak Studies.', styleClass: 'topic-programming', interest: 'exam' },
    { name: 'Spanish Language', description: 'A1 Spanish: greetings, numbers, verbs and daily phrases.', styleClass: 'topic-arts', interest: 'language' },
    { name: 'German Language', description: 'A1 German: greetings, articles, numbers and daily phrases.', styleClass: 'topic-space', interest: 'language' },
    { name: 'Pashto Language', description: 'Everyday Pashto phrases with transliteration — our own language.', styleClass: 'topic-ecology', interest: 'language' },
];

export async function fetchTopics() {
    return STUDY_TRACKS;
}

export async function generateJourneyPlan(topic) {
    return await postToServer('/generate-journey-plan', { topic }) || {
        topicName: topic,
        totalLevels: 50,
        description: `Master ${topic} level by level — 5 questions per level, instant explanations, XP and streaks.`,
    };
}

export async function generateCurriculumOutline(payload) {
    return await postToServer('/generate-curriculum-outline', payload);
}

export async function generateLevelQuestions(payload) {
    return await postToServer('/generate-level-questions', payload);
}

export async function explainError(topic, question, userSelection, correctOption) {
    return await postToServer('/explain-error', { topic, question, userSelection, correctOption });
}

export async function processInterviewStep(history, topic) {
    return await postToServer('/interview-step', { history, topic });
}

export async function checkSystemStatus() {
    const start = Date.now();
    try {
        const res = await fetch(`${API_BASE_URL}/health`);
        const data = res.ok ? await res.json() : null;
        return {
            status: res.ok ? 'online' : 'offline',
            latency: Date.now() - start,
            aiConfigured: Boolean(data?.aiConfigured),
            offlineBankQuestions: data?.offlineBankQuestions || 0,
            version: data?.version || null,
        };
    } catch (e) {
        return { status: 'error', latency: 0, aiConfigured: false, offlineBankQuestions: 0 };
    }
}

/**
 * The Gemini key lives ONLY on the server — never in the browser.
 * Live voice uses the server token broker (/api/voice-token): the
 * browser receives a single-use ephemeral token, never the real key.
 */
export async function getAIClient() {
    const res = await fetch(`${API_BASE_URL}/voice-token`, { method: 'POST' });
    if (!res.ok) return null;
    const { token } = await res.json();
    if (!token) return null;
    const { GoogleGenAI } = await import('@google/genai');
    return new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: 'v1alpha' } });
}

export async function fetchExams() {
    try {
        const res = await fetch(`${API_BASE_URL}/exams`);
        if (res.ok) {
            const exams = (await res.json()).exams;
            try { localStorage.setItem('kt-exams-cache', JSON.stringify(exams)); } catch (_) {}
            return exams;
        }
        throw new Error('exams unavailable');
    } catch (e) {
        try { return JSON.parse(localStorage.getItem('kt-exams-cache') || '[]'); } catch (_) { return []; }
    }
}

export async function startMockExam(exam) {
    const data = await postToServer('/mock-exam', { exam });
    if (data && data.questions?.length) {
        try { localStorage.setItem(`kt-mock-cache-${exam}`, JSON.stringify(data)); } catch (_) {}
        return data;
    }
    // Offline: reuse the last downloaded paper for this exam.
    try {
        const cached = JSON.parse(localStorage.getItem(`kt-mock-cache-${exam}`) || 'null');
        if (cached) return { ...cached, offline: true };
    } catch (_) {}
    return data;
}
