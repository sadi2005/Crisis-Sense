# CrisisSense AI - منصة إدارة الأزمات الإنسانية

## Overview
CrisisSense AI is an Arabic RTL crisis management platform for humanitarian organizations.
- **Citizen Portal** (`/`): Multi-step report submission for citizens
- **Login** (`/login`): Institutional login with organization roles
- **Dashboard** (`/dashboard`): Command center with KPIs, AI analysis, human oversight, audit trail

## Architecture
- **Frontend**: React + TypeScript + Tailwind CSS + Shadcn UI (RTL Arabic)
- **Backend**: Express.js + express-session for auth
- **Data**: In-memory storage (pluggable for future DB)
- **AI**: Anthropic Claude API with mock fallback (connects when ANTHROPIC_API_KEY is set)

## Philosophy
- Sensemaking, not decision-making. AI interprets and connects; humans decide.
- Arabic RTL is core identity, not translation.
- Designed for sensitive environments (NGOs, UN agencies, crisis zones).

## Project Structure
```
client/src/
  pages/
    citizen-portal.tsx    # Citizen report form (4-step)
    login.tsx             # Institutional login page
    dashboard.tsx         # Organization dashboard with AI analysis
  lib/
    auth.tsx              # Auth context/provider
    queryClient.ts        # TanStack Query config
  App.tsx                 # Routes: /, /login, /dashboard
  index.css              # Theme tokens
shared/
  schema.ts              # Types, categories, areas, Zod schemas
server/
  routes.ts              # API endpoints with auth middleware
  storage.ts             # In-memory storage + seed data
  services/
    aiService.ts         # AI analysis (Claude API + mock fallback)
  index.ts               # Express server entry
```

## Authentication
- Session-based auth with express-session (SESSION_SECRET env var)
- 5 organizations: UNRWA, WHO, UNICEF, ICRC, WFP
- 3 roles: admin, analyst, viewer
- Demo accounts: admin/admin123, analyst/analyst123, who_admin/who123, unicef_admin/unicef123, icrc_analyst/icrc123, wfp_viewer/wfp123
- Viewer role cannot approve/reject analyses

## AI Service
- Primary: Anthropic Claude API (when ANTHROPIC_API_KEY env var is set)
- Fallback: Structured mock data (always works)
- Features: 1hr cache, 30s cooldown, 30s timeout, Zod validation
- Output: Arabic narrative, hypotheses with likelihood/evidence, watch points with metrics/thresholds, confidence score, disclaimer

## Human Oversight
- Approve/reject AI analysis with reviewer notes
- Audit trail tracks all actions (login, analysis generation, approvals, rejections)
- Confidence level displayed as percentage meter
- Disclaimer always visible: "تفسير تحليلي — لا يُعد توصية تنفيذية"

## API Endpoints
### Public
- `POST /api/reports` - Create citizen report
- `GET /api/reports` - List reports (filters: q, category, region, severity, limit, offset)
- `GET /api/reports/stats` - KPI statistics
- `GET /api/crises` - List crises
- `GET /api/monitoring/signals` - Monitoring signals

### Auth
- `POST /api/auth/login` - Login
- `POST /api/auth/logout` - Logout
- `GET /api/auth/me` - Current user

### Protected (require login)
- `POST /api/sensemaking/generate/:crisisId` - Generate AI analysis
- `GET /api/sensemaking/history/:crisisId` - Analysis history
- `POST /api/sensemaking/:recordId/review` - Approve/reject analysis
- `GET /api/audit` - Audit log
- `POST /api/export/crises/:crisisId` - Export crisis report

## Design
- Calm institutional palette (slate/gray tones, not flashy gradients)
- IBM Plex Sans Arabic font
- High contrast, professional typography
- Dashboard header: dark slate (#1e293b)
