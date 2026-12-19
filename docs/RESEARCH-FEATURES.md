# Research: Pakistan's Biggest Tests + Wow Features (15 Dec 2026)

## Track ranking (build engines, share banks)
1. BISE Board 9-12 — biggest funnel (~444k matric candidates, 8 KP boards)
2. MDCAT — 180 MCQ/3h, no negative, pass 55% (140k registered 2025); NUMS variant
3. ETEA KP — 100 MCQ CBT; ECAT variant
4. Civil service GK — CSS MPT 200 MCQ, PMS-KP, PPSC one-paper (-0.25), KPPSC
5. ISSB — intelligence + WAT + sentence completion + GTO + interview
6. IELTS — 4 modules, bands 0-9
7. NTS GAT — verbal/quant/analytical
8. HEC LAT — law admission

## Implemented in v4.1
- Mock Exams: 8 pattern-accurate timed mini-mocks (MDCAT, ETEA, IELTS with
  band predictor, ISSB, CSS/PMS, KPPSC/PPSC with negative marking, GAT, LAT),
  subject breakdown, weak-area drill advice, downloadable certificate
- 205-question offline bank, 14 categories (added IELTS, ISSB intelligence,
  CSS GK, everyday science, computer IT, Urdu)
- Elo mastery ladder per topic, voice read-aloud (quiz + mock),
  Gemini Live voice tutor via server ephemeral-token broker
- Flash-Lite default model (free-tier quota: ~500 requests/day vs ~20)

## Next wow features (ranked)
1. WAT + sentence-completion ISSB trainer (timed words)
2. IELTS AI writing grader (4 criteria) + speaking simulator
3. Spaced-repetition mistake notebook (SRS library exists — surface it)
4. Pashto/Urdu UI toggle + Roman Urdu explanations
5. Teacher/gov dashboard: mastery %, district/girls/rural/offline cuts
6. Weekly leagues + district leaderboard (Charsadda vs Peshawar vs Swat)
7. Downloadable offline packs per exam

## Gov-officer angle
KP "Parho KP" reforms (Aug 2026) want digitised curriculum on phones,
offline classes, Urdu/English/Pashto, AI personalisation, literacy
+30-35% in 2 years. Knowledge Tester already demos: airplane-mode mock exam,
zero cost per student offline, KPK tracks, certificates.
Demo tip: turn on airplane mode live in front of officers, run a mock.

## Gemini key facts
- Pakistan supported; free key from Google AI Studio, no card
- Free Flash ~20 req/day, Flash-Lite ~500/day (per project) — design AI
  as scarce + cached, offline bank as the base
- Key stays server-side (Render env API_KEY); browser voice uses
  single-use ephemeral tokens locked to model + instructions
