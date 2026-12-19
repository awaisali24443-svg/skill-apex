import { LOCAL_STORAGE_KEYS } from '../constants.js';
import * as firebaseService from './firebaseService.js';
import { showToast } from './toastService.js';
import * as vfxService from './vfxService.js';
import * as soundService from './soundService.js';

const defaultStats = {
    level: 1, xp: 0, coins: 0,
    currentStreak: 0, longestStreak: 0, lastQuizDate: null,
    totalQuizzesCompleted: 0, totalPerfectQuizzes: 0, totalMocksCompleted: 0,
    questionsSaved: 0, fastAnswersCount: 0, nightOwlSessions: 0,
    totalAuralMinutes: 0, uniqueTopicsPlayed: [], unlockedAchievements: [],
    daily: { date: null, quizzes: 0, xp: 0, mocks: 0, saved: 0 },
};

let stats = { ...defaultStats };
let celebrationWired = false;

const LANGUAGE_TOPICS = ['spanish', 'german', 'french', 'arabic', 'pashto', 'urdu', 'ielts'];
const EXAM_TOPICS = ['mdcat', 'etea', 'ielts', 'issb', 'css', 'pms', 'kppsc', 'ppsc', 'gat', 'lat'];

async function loadStats() {
    try {
        const stored = localStorage.getItem(LOCAL_STORAGE_KEYS.GAMIFICATION);
        if (stored) stats = { ...defaultStats, ...JSON.parse(stored) };
        const remote = await firebaseService.fetchUserData('gamification');
        if (remote && (remote.xp > stats.xp || remote.level > stats.level)) {
            stats = { ...defaultStats, ...stats, ...remote };
            localStorage.setItem(LOCAL_STORAGE_KEYS.GAMIFICATION, JSON.stringify(stats));
        }
        firebaseService.updateLeaderboardScore(stats);
        window.dispatchEvent(new CustomEvent('gamification-updated'));
    } catch (e) { console.error('Stats Init Error:', e); }
}

function saveStats() {
    localStorage.setItem(LOCAL_STORAGE_KEYS.GAMIFICATION, JSON.stringify(stats));
    firebaseService.saveUserData('gamification', stats);
    firebaseService.updateLeaderboardScore(stats);
    window.dispatchEvent(new CustomEvent('gamification-updated'));
}

function wireCelebrations() {
    if (celebrationWired) return;
    celebrationWired = true;
    window.addEventListener('level-up', (e) => {
        showToast(`🎉 LEVEL UP! You reached Level ${e.detail.level} (+100 coins)`, 'success', 5000);
        try { soundService.playSound('achievement'); } catch (_) {}
        try { vfxService.burstConfetti(window.innerWidth / 2, window.innerHeight / 3); } catch (_) {}
    });
    window.addEventListener('achievement-unlocked', (e) => {
        showToast(`🏆 Achievement unlocked: ${e.detail.name} (+${e.detail.coins} coins)`, 'success', 5000);
        try { soundService.playSound('achievement'); } catch (_) {}
        try { vfxService.burstConfetti(window.innerWidth / 2, window.innerHeight / 2); } catch (_) {}
    });
}

export function init() { wireCelebrations(); loadStats(); }
export function getStats() { return { ...stats }; }
export function getXpForNextLevel(level) { return level * 1000; }

function todayKey() { return new Date().toISOString().slice(0, 10); }
function ensureDaily() {
    if (!stats.daily || stats.daily.date !== todayKey()) {
        stats.daily = { date: todayKey(), quizzes: 0, xp: 0, mocks: 0, saved: 0 };
    }
}

export function updateStatsOnQuizCompletion(quizAttempt) {
    const today = new Date();
    const last = stats.lastQuizDate ? new Date(stats.lastQuizDate) : null;
    if (last) {
        const diffDays = Math.floor((today - last) / (1000 * 60 * 60 * 24));
        if (diffDays === 1) stats.currentStreak++;
        else if (diffDays > 1) stats.currentStreak = 1;
    } else {
        stats.currentStreak = 1;
    }
    stats.longestStreak = Math.max(stats.longestStreak || 0, stats.currentStreak);
    stats.lastQuizDate = today.toISOString();

    const xp = quizAttempt.xpGained || 50;
    stats.xp += xp;
    stats.coins = (stats.coins || 0) + Math.round(xp / 5);
    stats.totalQuizzesCompleted++;

    // Counters that were dead in v1, now alive:
    if (quizAttempt.totalQuestions > 0 && quizAttempt.score >= quizAttempt.totalQuestions) {
        stats.totalPerfectQuizzes++;
    }
    const topic = String(quizAttempt.topic || '').toLowerCase();
    if (topic && !stats.uniqueTopicsPlayed.includes(topic)) stats.uniqueTopicsPlayed.push(topic);
    const isExam = EXAM_TOPICS.some(t => topic.includes(t)) || topic.includes('mock');
    if (isExam) stats.totalMocksCompleted = (stats.totalMocksCompleted || 0) + 1;
    const hour = today.getHours();
    if (hour >= 22 || hour < 4) stats.nightOwlSessions++;

    ensureDaily();
    stats.daily.quizzes++;
    stats.daily.xp += xp;
    if (isExam) stats.daily.mocks++;

    while (stats.xp >= getXpForNextLevel(stats.level)) {
        stats.xp -= getXpForNextLevel(stats.level);
        stats.level++;
        stats.coins += 100;
        window.dispatchEvent(new CustomEvent('level-up', { detail: { level: stats.level } }));
    }
    checkAchievements();
    saveStats();
}

export function checkQuestProgress(event) {
    if (event.type === 'save_question') {
        stats.questionsSaved++;
        ensureDaily();
        stats.daily.saved++;
        checkAchievements();
        saveStats();
    }
    if (event.type === 'aural_minutes') {
        stats.totalAuralMinutes += Math.max(0, Number(event.minutes) || 0);
        checkAchievements();
        saveStats();
    }
}

// Daily quests: 3 per day, same for everyone, reset at midnight.
const QUEST_POOL = [
    { id: 'q-quiz2', name: 'Warm Up', description: 'Complete 2 quizzes today', target: 2, metric: 'quizzes', reward: 30 },
    { id: 'q-xp150', name: 'XP Hunter', description: 'Earn 150 XP today', target: 150, metric: 'xp', reward: 40 },
    { id: 'q-mock1', name: 'Exam Warrior', description: 'Take 1 mock exam today', target: 1, metric: 'mocks', reward: 50 },
    { id: 'q-save2', name: 'Collector', description: 'Save 2 questions to Library', target: 2, metric: 'saved', reward: 25 },
    { id: 'q-quiz4', name: 'Marathon', description: 'Complete 4 quizzes today', target: 4, metric: 'quizzes', reward: 60 },
    { id: 'q-xp300', name: 'Power Day', description: 'Earn 300 XP today', target: 300, metric: 'xp', reward: 80 },
];

export function getDailyQuests() {
    ensureDaily();
    const seed = todayKey().split('-').reduce((a, n) => a + Number(n), 0);
    const picked = [0, 1, 2].map(i => QUEST_POOL[(seed + i * 2) % QUEST_POOL.length]);
    const unique = [...new Map(picked.map(q => [q.id, q])).values()];
    return unique.map(q => {
        const current = stats.daily[q.metric] || 0;
        return { ...q, currentValue: Math.min(current, q.target), isComplete: current >= q.target,
                 progressPercent: Math.min(100, (current / q.target) * 100) };
    });
}

function achievementDefs() {
    const langs = stats.uniqueTopicsPlayed.filter(t => LANGUAGE_TOPICS.some(l => t.includes(l))).length;
    return [
        { id: 'consistency', name: 'Habitual Learner', description: '3-day learning streak', icon: 'zap', target: 3, value: stats.currentStreak },
        { id: 'streak7', name: 'Week Warrior', description: '7-day learning streak', icon: 'zap', target: 7, value: stats.longestStreak || stats.currentStreak },
        { id: 'streak30', name: 'Unstoppable', description: '30-day learning streak', icon: 'zap', target: 30, value: stats.longestStreak || stats.currentStreak },
        { id: 'perfect', name: 'Flawless', description: '5 perfect quizzes', icon: 'target', target: 5, value: stats.totalPerfectQuizzes },
        { id: 'perfect25', name: 'Perfectionist', description: '25 perfect quizzes', icon: 'target', target: 25, value: stats.totalPerfectQuizzes },
        { id: 'quizzes10', name: 'Getting Started', description: 'Complete 10 quizzes', icon: 'book', target: 10, value: stats.totalQuizzesCompleted },
        { id: 'quizzes100', name: 'Century', description: 'Complete 100 quizzes', icon: 'book', target: 100, value: stats.totalQuizzesCompleted },
        { id: 'mocks5', name: 'Exam Warrior', description: 'Take 5 mock exams (MDCAT/ISSB/IELTS...)', icon: 'star', target: 5, value: stats.totalMocksCompleted || 0 },
        { id: 'mocks25', name: 'Officer Material', description: 'Take 25 mock exams', icon: 'star', target: 25, value: stats.totalMocksCompleted || 0 },
        { id: 'polyglot', name: 'Polyglot', description: 'Study 3 different languages', icon: 'globe', target: 3, value: langs },
        { id: 'explorer', name: 'Explorer', description: 'Play 10 different topics', icon: 'globe', target: 10, value: stats.uniqueTopicsPlayed.length },
        { id: 'nightowl', name: 'Night Owl', description: '10 late-night study sessions', icon: 'moon', target: 10, value: stats.nightOwlSessions },
        { id: 'collector', name: 'Collector', description: 'Save 20 questions to Library', icon: 'archive', target: 20, value: stats.questionsSaved },
        { id: 'level10', name: 'Rising Star', description: 'Reach Level 10', icon: 'star', target: 10, value: stats.level },
    ];
}

function checkAchievements() {
    if (!Array.isArray(stats.unlockedAchievements)) stats.unlockedAchievements = [];
    for (const ach of achievementDefs()) {
        if (ach.value >= ach.target && !stats.unlockedAchievements.includes(ach.id)) {
            stats.unlockedAchievements.push(ach.id);
            const coins = 50;
            stats.coins = (stats.coins || 0) + coins;
            window.dispatchEvent(new CustomEvent('achievement-unlocked', { detail: { name: ach.name, coins } }));
        }
    }
}

export function getAchievementsProgress() {
    return achievementDefs().map(ach => ({
        id: ach.id, name: ach.name, description: ach.description, icon: ach.icon,
        target: ach.target, currentValue: Math.min(ach.value, ach.target),
        isUnlocked: ach.value >= ach.target, isMaxed: ach.value >= ach.target,
        progressPercent: Math.min(100, (ach.value / ach.target) * 100),
    }));
}
