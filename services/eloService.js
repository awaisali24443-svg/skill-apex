/**
 * Per-topic Elo rating — adaptive difficulty signal.
 * Beat hard questions, rating climbs; miss easy ones, it drops.
 * Stored on-device; shown in Analytics as a mastery ladder.
 */
const KEY = 'skill-apex-elo';

function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; }
}

export function getRatings() {
    return load();
}

export function recordAnswer(topic, difficulty, isCorrect) {
    const ratings = load();
    const current = ratings[topic]?.rating || 1000;
    const questionRating = 800 + (difficulty || 2) * 200; // d1=1000 d2=1200 d3=1400
    const expected = 1 / (1 + 10 ** ((questionRating - current) / 400));
    const next = Math.round(current + 32 * ((isCorrect ? 1 : 0) - expected));
    ratings[topic] = {
        rating: Math.max(400, Math.min(2400, next)),
        answered: (ratings[topic]?.answered || 0) + 1,
        correct: (ratings[topic]?.correct || 0) + (isCorrect ? 1 : 0),
    };
    try { localStorage.setItem(KEY, JSON.stringify(ratings)); } catch (e) {}
    return ratings[topic].rating;
}

export function ratingLabel(rating) {
    if (rating >= 1800) return 'Master';
    if (rating >= 1500) return 'Advanced';
    if (rating >= 1250) return 'Proficient';
    if (rating >= 1050) return 'Developing';
    return 'Beginner';
}
