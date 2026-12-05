# Renova · frontend (React)

Staff web app for the juvenile reform center integration project.
Stack: React 18 + Vite + React Router. Backend (Node.js + PostgreSQL + JWT) in `workshops-backend/`.

Every page reads its data from the API (PostgreSQL). Demo data is **synthetic** and comes from the seed scripts; never put real minors' information in the database.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
```

Calls to `/api/...` are forwarded to the API on `http://localhost:5001` (see `vite.config.js`).
Start the API first: `cd workshops-backend && npm install && npm run dev` (needs `workshops-backend/.env`,
copied from `.env.example`). Port 5001, not 5000: macOS keeps 5000 for AirPlay Receiver.

### With Docker (whole platform: database, API, web app)

```bash
cp .env.example .env          # then fill in the secrets (instructions inside)
docker compose up -d --build
docker compose exec api npm run db:setup   # first time only: demo accounts and data
```

Open http://localhost:8080. The database is kept in the `db-data` volume
(`docker compose down -v` deletes it). The API applies new migrations each time it starts.

### Tests

```bash
cd workshops-backend
createdb juvenile_test
DB_NAME=juvenile_test npm run db:setup     # on an EMPTY database
DB_NAME=juvenile_test npm test
```

GitHub Actions (`.github/workflows/ci.yml`) runs the same on every push: API tests on a fresh
PostgreSQL, the web app build, and both Docker image builds.

### Demo accounts (synthetic, front-end only until the backend exists)

Password for all: `Demo2026!` · two-step code (accounts marked MFA): `123456`

| Role | Email | MFA |
|------|-------|-----|
| System administrator | admin@renova.demo | yes |
| Supervisor | supervisor@renova.demo | yes |
| Medical staff | medical@renova.demo | yes |
| Educator | educator@renova.demo | no |
| Workshop trainer | trainer@renova.demo | no |
| Social worker | social@renova.demo | no |
| Supervision staff | supervision@renova.demo | no |

The sidebar only shows the screens allowed for the signed-in role (see `src/config/navigation.js`).

## Project structure

```
src/
├── App.jsx                 routes (built from config/navigation.js)
├── main.jsx
├── api/client.js           fetch wrapper: JWT in memory + automatic refresh
├── auth/AuthContext.jsx    current user (fake for now, replace with real login)
├── config/navigation.js    roles + which role sees which screen
├── components/             SHARED: Layout, Sidebar, PageHeader, RequireRole, StatusPill, ProgressBar, Icons
├── styles/global.css       SHARED: colours, buttons, cards, tables, form fields
└── pages/
    ├── Login/              sign-in + two-step verification (FR-01)
    ├── Dashboard/          management indicators (FR-11)
    ├── Residents/          list + profile (FR-02, FR-03)
    ├── ResidentForm/       create / edit a resident record (FR-02)
    ├── Education/          classes, attendance, results
    ├── Workshops/          workshops, attendance, RFID (FR-08)
    ├── Points/             points, approvals, rewards (FR-05, 06, 07)
    ├── Incidents/          report and follow up incidents
    ├── SocialFollowUp/     social worker's assigned cases
    ├── Medical/            restricted medical record (FR-09)
    ├── Reports/            PDF follow-up reports (FR-10)
    ├── Admin/              staff accounts, roles, departments (FR-04)
    └── AuditLog/           audit trail viewer (FR-12)
```

Each page folder holds its components and its own `.css`; data comes from the API (`src/api/`).

## Git workflow (one branch per student)

1. One person pushes this whole project to `main` first.
2. Each student creates their branch **from main**:

   | Interface   | Branch                 | Folder you own          |
   |-------------|------------------------|-------------------------|
   | Dashboard   | `feature/dashboard`    | `src/pages/Dashboard/`  |
   | Residents   | `feature/residents`    | `src/pages/Residents/`  |
   | Points      | `feature/points`       | `src/pages/Points/`     |
   | Workshops   | `feature/workshops`    | `src/pages/Workshops/`  |
   | Medical     | `feature/medical`      | `src/pages/Medical/`    |

   ```bash
   git checkout main && git pull
   git checkout -b feature/points
   ```

3. **Only change files inside your own folder.** Shared files (`components/`, `styles/`,
   `config/`, `auth/`, `api/`, `App.jsx`) change through a small separate pull request to
   `main`, agreed with the team. This keeps merges free of conflicts.
4. Get the latest shared changes regularly:

   ```bash
   git checkout feature/points
   git pull origin main      # or: git rebase main
   ```

5. Open a pull request into `main` when a part works; someone else reviews it.

## Connecting to the backend later

Each page has `// TODO: api(...)` comments where the mock data should be replaced by a call to
the Node.js API, for example:

```js
import { api } from '../../api/client.js';
const residents = await api('/residents');
```

Hiding a screen in the interface is not security: the API must check the user's role on every request.
