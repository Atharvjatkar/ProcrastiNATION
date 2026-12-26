# ProcrastiNATION

**Stop scrolling. Start doing.**  
An AI-powered anti-procrastination task-execution agent powered by **Sarvam AI** (`sarvam-105b`, `sarvam-vision-v1`, `saaras:v4`, `bulbul:v3`, `mayura:v1`), React + Vite + Tailwind CSS, Node.js + Express, and SQLite.

## Core Features
- **AI Task-Execution Agent (`sarvam-105b`)**: Parses messy natural-language instructions into prioritized tasks, micro-subtasks, realistic time-blocked schedules (`Asia/Kolkata`), and executable tool proposals.
- **PDF Upload (`POST /api/agent/documents/extract`)**: Accepts PDF assignments, briefs, syllabi, and schedules via `sarvam-vision-v1`, extracts chunked tasks with deterministic IST deadline resolution, flags ambiguous or overdue deadlines, verifies source quotes against parsed text, and queues plans for review before saving.
- **Deadline Rescue & Replan (`POST /api/agent/deadline-rescue`)**: Computes remaining time and IST schedule blocks deterministically on the backend, flags unrealistic workloads, preserves completed (`is_done`) subtasks on replanning, generates a starter outline + 2-minute first step, and launches Focus Mode upon approval.
- **Voice Interaction & Commands (`saaras:v4`, `bulbul:v3`)**:
  - Push-to-Talk & text fallback voice command router (`POST /api/voice/command`) supporting **English, Hindi, and Marathi** (`"What should I do next?"`, `"Help me start"`, `"Move this task to tomorrow"`, `"I have only two hours"`, `"Summarise my pending assignments"`).
  - Clarifies ambiguous task references instead of guessing, confirms mutations before writing to SQLite, and plays spoken summaries & daily briefs (`POST /api/voice/speak`, `POST /api/voice/daily-brief`).
- **Human-in-the-Loop Approvals & Real Outputs**: Edit plans inline and confirm before execution; persists tasks, study notes, presentation outlines, email drafts (explicitly labeled as drafts — never falsely claiming sent), focus sessions, activity history, and inspectable/deletable AI memory in SQLite.
- **Focus Mode**: 2m/15m/25m/50m timer bound to your active task alongside **I'm stuck** (`90s` unblock) and **Deadline Rescue** on one screen.

## Quick Start (Local)

1. Copy `.env.example` to `.env` and add your `SARVAM_API_KEY` and `SESSION_SECRET`:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies:
   ```bash
   npm run install:all
   ```
3. Run development servers (API on `:4000`, Vite UI on `:5173`):
   ```bash
   npm run dev
   ```
4. Run automated backend & Sarvam integration tests:
   ```bash
   npm test
   ```
5. Build & run in production mode:
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```

## Deploying on Render (Free Tier Demo)

1. Push the `ProcrastiNATION` directory to its own GitHub repository (ensure `.env` is excluded).
2. Create a new **Blueprint** or **Web Service** on Render using `render.yaml`:
   - **Plan:** `free` (no paid persistent disk; demo SQLite data resets when the service spins down or redeploys)
   - **Runtime:** Node (`>=22.13.0`, pinned via `.node-version`)
   - **Build Command:** `npm run install:all && npm run build`
   - **Start Command:** `npm start`
   - **Health Check:** `/api/health`
   - **Database:** `DATABASE_PATH=./data/procrastination.db` (auto-created on startup)
3. Set `SARVAM_API_KEY` in Render Environment Variables (`SESSION_SECRET` auto-generates).
