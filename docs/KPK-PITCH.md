# Knowledge Tester — KPK Competition Pitch (mouth script, ~3 minutes)

Assalamualaikum. My name is Awais Ali, BS Computer Science, GCMS Shabqadar.
My project is **Knowledge Tester — an AI knowledge tester built for the students
of Khyber Pakhtunkhwa.**

**The problem.** Our students prepare for MDCAT, ETEA, board exams and KPPSC
from expensive academies and photocopied notes. In villages like Shabqadar,
internet is weak, data is expensive, and load-shedding is daily. Most
learning apps die the moment the internet dies.

**The solution.** Knowledge Tester turns preparation into a game. Pick your track —
Biology for MDCAT, Physics for ETEA, Computer Science, Pakistan & KP
General Knowledge for KPPSC. A calibration interview finds your level.
Then you climb levels of 5 questions. Every answer is explained instantly —
not just right or wrong, but *why*. You earn XP, keep streaks, save hard
questions for spaced repetition, and compete on the leaderboard.

**The killer feature.** Knowledge Tester never dies. With internet and an AI key,
Gemini generates fresh questions. Without internet, a built-in bank of 120
verified questions serves the full quiz offline. A student in a village
with no signal gets the same learning as a student in Peshawar.

**Security and honesty.** The AI key lives only on the server, never in the
browser. APIs are rate-limited and validated. There are no fake screens in
this app — if a feature needs the internet, it says so.

**Future.** Pashto and Urdu question banks, teacher dashboards for colleges,
district-level leaderboards — Charsadda vs Peshawar vs Swat — and offline
sync for whole classrooms on one phone hotspot.

Knowledge Tester: made in Shabqadar, for every student of KPK. Thank you.

## Judge Q&A — honest answers
- *Is the AI real?* Yes, Gemini server-side with Hugging Face fallback,
  15-second timeout. Without a key the offline bank serves — try airplane mode.
- *Where do questions come from offline?* 120 curated questions, 8
  categories, difficulty-ramped, each with explanation and insight.
- *Accounts?* Firebase email/Google, or guest mode. Progress syncs when online.
- *What is not finished?* Live voice tutor needs a server token broker;
  the app says so honestly instead of faking it.
- *Cost to run?* Free tier hosting; offline mode costs nothing per student.
