# ProcrastiNATION

**Stop scrolling. Start doing.**  
An AI-powered anti-procrastination task-execution agent powered by **Sarvam AI** (`sarvam-105b`, `saaras:v4`, `bulbul:v3`), React + Vite + Tailwind CSS, Node.js + Express, and SQLite.

## Features
- **AI Task-Execution Agent (Sarvam 105B)**: Parses messy natural-language instructions into prioritized tasks, micro-subtasks, realistic time-blocked schedules, and executable tool proposals.
- **Human-in-the-Loop Approvals**: Review, toggle, or conversationally modify proposed actions before execution. Email drafts require explicit review/approval and never falsely claim delivery.
- **Voice Interaction (Saaras v4 & Bulbul v3)**: Speak instructions directly via microphone (`POST /api/voice/transcribe`) and hear spoken task plans and daily briefs (`POST /api/voice/speak`, `POST /api/voice/daily-brief`).
- **Real Tool Outputs**: Persists tasks, subtasks, structured study notes, presentation outlines, email drafts, focus sprints, activity logs, and inspectable/deletable AI memory in SQLite.
- **Focus Mode**: Distraction-free 15m/25m/50m sprint timer linked directly to active tasks.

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

## Deploying on Render

1. Push the `ProcrastiNATION` directory to its own GitHub repository.
2. Create a new **Blueprint** or **Web Service** on Render using `render.yaml`:
   - **Runtime:** Node (`>=22.13.0`, pinned via `.node-version`)
   - **Build Command:** `npm run install:all && npm run build`
   - **Start Command:** `npm start`
   - **Health Check:** `/api/health`
3. Set `SARVAM_API_KEY` (and `CLIENT_URL` if using a custom domain) in Render Environment Variables.
4. *(Optional)* Attach a Render Persistent Disk and set `DATABASE_PATH` to the mounted disk path so SQLite data persists across redeploys.
