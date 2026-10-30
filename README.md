# Renova · frontend (React)

Staff web app for the juvenile reform center integration project.
Stack: React 18 + Vite + React Router. Backend (Node.js + PostgreSQL + JWT) is a separate project.

All data in `mockData.js` files is **synthetic**. Never put real minors' information here.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
```

Calls to `/api/...` are forwarded to `http://localhost:3000` (see `vite.config.js`).
Until the login screen exists, a fake user is logged in. Use the **Demo role** selector in the
header to see how the sidebar and screens change per role.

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
    ├── Dashboard/          interface 1
    ├── Residents/          interface 2
    ├── Points/             interface 3
    ├── Workshops/          interface 4
    └── Medical/            interface 5
```

Each page folder holds its components, its own `.css` and its `mockData.js`.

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
