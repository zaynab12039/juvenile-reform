# Renova – Juvenile Rehabilitation Management System

**Renova** is a web-based management application designed to support the administrative and operational activities of a juvenile rehabilitation center.

The platform aims to centralize essential information and simplify daily workflows through a role-based interface covering resident management, medical records, workshops, points tracking, and administrative monitoring.

## Key Features

- **Dashboard:** Overview of important information and management activities.
- **Resident Management:** Organize and manage resident-related information.
- **Medical Management:** Support the management of medical records.
- **Points Management:** Track points and related activities.
- **Workshop Management:** Organize workshops and monitor participation.
- **Role-Based Access:** Display different interfaces and functionalities according to staff roles.

## Technologies Used

### Frontend
- React 18
- JavaScript
- Vite
- React Router
- CSS

### Backend (separate project)
- Node.js
- PostgreSQL
- JWT Authentication

## Project Structure

The frontend is organized into reusable components and dedicated modules:

```text
src/
├── App.jsx
├── main.jsx
├── api/
├── auth/
├── config/
├── components/
├── styles/
└── pages/
    ├── Dashboard/
    ├── Residents/
    ├── Points/
    ├── Workshops/
    └── Medical/
```

## Getting Started

### Prerequisites
- Node.js
- npm

### Installation

Clone the repository:

```bash
git clone https://github.com/zaynab12039/juvenile-reform.git
cd juvenile-reform
```

Switch to the frontend development branch:

```bash
git checkout feature/dashboard
```

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

The application will be available at:

```text
http://localhost:5173
```

## Development Notes

- The frontend currently uses synthetic mock data for demonstration and development.
- The backend is maintained separately.
- API integration is planned for replacing mock data with backend responses.
- Role-based interface visibility must be complemented by backend authorization checks.

## Branches

The project development is organized into separate feature branches:

| Branch | Area |
|---|---|
| `main` | Main branch |
| `feature/dashboard` | Dashboard |
| `feature/dashboard-auth` | Dashboard authentication |
| `feature/residents` | Resident management |
| `feature/medical` | Medical management |
| `feature/points` | Points management |
| `feature/workshops` | Workshop management |
| `feature/rfid-workshops-points` | RFID, workshops and points |
| `fix/relative-api-urls` | API URL corrections |

## Data Privacy

This project concerns a sensitive environment involving minors. Only synthetic demonstration data should be included in the public repository. Never publish real residents' personal, medical, or identifying information.

---

**Project:** Renova – Juvenile Rehabilitation Management System
