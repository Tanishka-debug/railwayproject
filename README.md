# Sectionwise — AI-Powered Train Traffic Control

A working full-stack prototype implementing the system from your report
*"Maximizing Section Throughput Using AI-Powered Precise Train Traffic
Control"*: Flask + SQLite backend, a Google OR-Tools constraint-programming
optimizer, and a browser dashboard — no separate build step required.

## What's implemented

- **Authentication** — email/password login, sessions, controller vs
  administrator roles.
- **Network management** — stations, sections (track/junction/platform,
  with capacity & minimum separation), and routes built from ordered
  sections with travel times.
- **Train management** — train number, type, route, priority, planned
  departure time, status.
- **Scenario & event management** — group trains into a scenario, then
  simulate delays, section blockages, priority changes, or altered running
  times.
- **Conflict detection** — flags any two trains whose planned occupancy of
  the same section overlaps within its minimum separation.
- **AI optimization engine** (`optimizer.py`) — builds a CP-SAT model with
  Google OR-Tools: hard constraints for route sequencing, section
  no-overlap (with separation padding) and blockages; a soft objective that
  minimizes priority-weighted delay. Returns a conflict-free recommended
  schedule when one exists.
- **Dashboard** — fleet status, live alerts, conflict list.
- **Reports & comparison** — baseline (planned/first-come-first-served) vs
  optimized schedule: trains completed, average delay, waiting time,
  conflicts.
- **Database** — SQLite via SQLAlchemy, matching the ER design in your
  report (Users, Stations, Sections, Routes, RouteSegments, Trains,
  Scenarios, ScenarioTrains, Events, OptimizationRuns, Recommendations,
  TrainMovements).

## Run it locally

```bash
cd railway_project
python3 -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

Open **http://127.0.0.1:5000**.

A default administrator is created automatically on first run:

- Email: `admin@railway.local`
- Password: `admin123`

(Change `SECRET_KEY` in `app.py` and this password before deploying
anywhere beyond your own machine.)

## Quickest way to see it work

1. Sign in with the default admin account.
2. Open **Admin** in the sidebar → **Load demo data**. This creates 3
   stations, 4 sections, 2 routes and 3 trains that converge on a shared
   junction/platform, plus a scenario with a 10-minute delay event already
   applied.
3. Go to **Scenarios**, open "Demo: Morning peak conflict", and click
   **Check conflicts** — you'll see the baseline conflicts.
4. Go to **Optimization**, select the scenario, and click **Run
   optimization** — the solver reorders/delays trains (favoring higher
   priority) until every conflict is resolved, and shows a before/after
   timeline chart.
5. Go to **Reports** to see the full baseline-vs-optimized metrics table.

From there, add your own stations/sections/routes/trains under **Network**
and **Trains**, build new scenarios, and simulate your own delays or
blockages.

## Project structure

```
railway_project/
├── app.py            Flask app: all REST API routes (auth, network,
│                      trains, scenarios, events, optimization, reports)
├── models.py          SQLAlchemy models (the ER design from the report)
├── optimizer.py        Conflict detection + OR-Tools CP-SAT optimizer
├── requirements.txt
├── templates/
│   └── index.html      Single-page shell
└── static/
    ├── css/style.css   Design system
    └── js/app.js       All frontend logic (vanilla JS, fetch-based)
```

## API overview

| Endpoint | Purpose |
|---|---|
| `POST /api/register`, `/api/login`, `/api/logout`, `GET /api/me` | Auth |
| `GET/POST /api/stations`, `/api/sections`, `/api/routes` | Network management |
| `GET/POST/PUT/DELETE /api/trains(/<id>)` | Train management |
| `GET/POST /api/scenarios`, `POST /api/scenarios/<id>/trains` | Scenario management |
| `POST /api/events`, `GET /api/scenarios/<id>/events` | Simulated disruptions |
| `GET /api/scenarios/<id>/validate` | Completeness check before optimizing |
| `GET /api/scenarios/<id>/conflicts` | Baseline conflict detection |
| `POST /api/optimization/run` | Runs the CP-SAT optimizer for a scenario |
| `GET /api/optimization/runs/<id>`, `/api/scenarios/<id>/runs` | Run history |
| `GET /api/reports/<run_id>` | Baseline vs optimized comparison report |
| `POST /api/admin/seed-demo` | Loads the demo network/scenario |

## Notes & limitations (same caveats as the report)

- This is a decision-support **prototype/simulation**, not a system
  connected to real signalling — it never sends commands to physical
  infrastructure.
- The optimizer runs with an 8-second solver time limit per request
  (`optimizer.py:optimize_scenario`) — adjust `time_limit_seconds` for
  larger scenarios.
- SQLite is used for simplicity; swap `SQLALCHEMY_DATABASE_URI` in
  `app.py` for PostgreSQL in a real deployment, as your report proposes.
- Passwords are hashed (Werkzeug's `generate_password_hash`); there's no
  password-reset flow yet.
