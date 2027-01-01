# workout_tracker
tracks workouts

A guided workout app that walks a session one step at a time — the way
Muse coached Strength B on Nov 15, 2026: one card per exercise, buttons
for sets/reps/weight, a "Show me" form image, and a Next button that
moves on. Completed lift sets are collected during the session and submitted
to the Health Log spreadsheet (the "Workouts" tab) in one go at the end.

Workouts: Strength A and Strength B from Jason's weekly plan, each with
jump-rope warm-up, the mobility sequence, and a balance step (balance
practice is in every workout, per Jason's Nov 15 request), plus
Mobility A, a standalone mobility session. Steps with set rows — lifts,
balance, and Mobility A's mobility steps — are checked off and logged;
the warm-up and the A/B mobility sequence are guided only.

## Run

    python3 backend/server.py

Then open http://localhost:8767 — the frontend is prebuilt in
frontend/dist, so no Node is needed to run it. The server prints its
link and the launch command on startup.

## Develop

    cd frontend && npm install && npm run dev   # Vite dev server, /api proxied to 8767
    npm run build                               # refresh frontend/dist

Backend: Python stdlib only, port 8767 (WORKOUT_GUIDE_PORT or --port).
Workout definitions live in a SQLite database, backend/workouts.db —
created and seeded on first run from the definitions in
backend/workouts.py. Seeding is append-only: a new definition in
workouts.py appends itself on the next start, and existing rows are
never overwritten, so edits made in the database (e.g. in DBeaver)
stick. Sets and reps are editable on every card and
you can navigate back to previous exercises; entries are kept in the app
until the final submit.

## Connect the spreadsheet (one-time, on your machine)

The app writes to the Health Log from the machine it runs on, through a
small Apps Script web app attached to the spreadsheet itself — the same
pattern as the Investment Tracker. No Google credentials live in the app;
the script executes as you, and its URL is the only secret.

1. Open the Health Log spreadsheet -> Extensions -> Apps Script.
2. Paste in apps-script/HealthLog.gs (replacing any stub code), save.
3. Deploy -> New deployment -> Web app: execute as Me, access
   "Anyone with the link". Copy the web app URL.
4. In backend/, copy .env.example to .env and set
   SHEETS_ENDPOINT=<the web app URL>. Restart the server.

Code changes to HealthLog.gs later need Deploy -> Manage deployments ->
New version, same as the Investment Tracker script.

## Daily check-in agent

`backend/daily_checkin.py` owns the daily weight + feeling check-in
(health.db table `daily_checkin`: date, weight_lb, feeling_flag
good/not_good, feeling_note) and its Sunday report. Jason's framing
(Jan 1, 2027): weight indicates the fitness goals are being reached
(eating and exercise); the feeling flag indicates those habits are
improving overall health. The report covers that pairing only — 7-day
weight average and trend, good vs flagged days with flagged notes, one
divergence line. Deterministic Python, no LLM.

- `POST /api/log/checkin` {date, weight_lb, feeling_flag, feeling_note}
- `GET /api/checkin/weekly-report` — the Sunday report as JSON,
  including the week's logged workouts as context (read-only; the
  report's subject stays weight + feeling). Add `?reasoning=1` for
  the bounded LLM reasoning layer: Python builds an evidence packet
  (check-ins + workout context), Gemini (GEMINI_API_KEY in
  backend/.env, GEMINI_MODEL optional) reasons over that packet only,
  inferences labelled as inferences, never diagnoses. Any LLM failure
  returns null reasoning and the deterministic report stands alone.
- `python3 backend/daily_checkin.py` — same report from the CLI
