# Knowledge Tester — AI Knowledge Tester

**Test your knowledge. Level up. Built for the students of Khyber Pakhtunkhwa.**

Knowledge Tester turns exam preparation into a game: pick a study track, climb
levels of 5 questions each, get instant explanations for every answer,
earn XP, keep your streak, and compete on the leaderboard.

## Why it wins in KPK classrooms

- **Never dead.** With a Gemini API key it generates fresh AI questions.
  Without a key, without internet, during load-shedding on a phone —
  a built-in bank of **205 verified questions** serves real quizzes
  instantly. Every feature has an offline path.
- **KPK-first tracks:** Computer Science (BS CS), Biology & Chemistry
  (MDCAT), Physics & Mathematics (ETEA / board), English, IELTS,
  ISSB Intelligence (Army/Navy/PAF), CSS/PMS GK, Urdu,
  Pakistan & KP General Knowledge (KPPSC), Islamic Studies, Cybersecurity.
- **Mock Exams:** timed, pattern-accurate mini-mocks for Pakistan's
  biggest tests — MDCAT, ETEA, IELTS (band predictor), ISSB, CSS/PMS,
  KPPSC/PPSC (negative marking), NTS GAT, HEC LAT — with subject
  breakdown, weak-area advice and a downloadable certificate.
- **Calibration interview** places you at the right starting level.
- **Teaches, not just tests:** every answer shows the correct option,
  why it is correct, and an extra insight. Mistakes can be saved to the
  Library for spaced repetition.
- **Gamification:** XP, levels, streaks, achievements, leaderboard,
  share-your-victory.
- **Accounts:** Firebase email / Google sign-in, or guest mode with zero
  friction. Progress syncs to the cloud; guest progress stays on device.
- **PWA:** installable on Android, works offline after first load.

## Run it

Prerequisites: Node.js 18+

```bash
npm install
npm start          # http://localhost:3000
npm test           # 49 smoke tests (offline engine, mocks, security, routes)
```

Optional AI generation: copy `.env.example` to `.env` and set `API_KEY`
(Gemini). The key stays on the server only — it is never sent to the
browser. `HF_API_KEY` enables the Hugging Face fallback.

## Architecture

- `server.js` — Express API. AI layer (Gemini → Hugging Face) with a
  15-second timeout, strict input validation, rate limiting, security
  headers, and a static-file allowlist (server code and secrets are
  never served). Falls back to the offline bank on any AI failure.
- `data/question-bank.json` — 120 curated questions, 8 categories,
  difficulty-ramped, deterministic per level.
- `modules/` — vanilla-JS screens (home, journeys, quiz, calibration,
  leaderboard, library, history, report, profile, settings, voice).
- `services/` — API client, Firebase auth/sync, gamification, SRS
  library, themes, sound, level cache (local → cloud → AI).
- `GET /api/health` — version, AI status, offline bank size.

## Honest limits

- Live voice tutor (Aural) runs through a server ephemeral-token
  broker and needs `API_KEY` set on the server; without it the app
  says so honestly. Quizzes, mocks and calibration work fully offline.
- Leaderboard and cloud sync need internet + Firebase; everything else
  works on-device.

## Author

Awais Ali — BS Computer Science, GCMS Shabqadar, Charsadda, KPK.
